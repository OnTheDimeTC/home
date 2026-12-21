import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';

const API = 'https://gmkynbhxmeqsqjunhesl.supabase.co';
const KEY = 'sb_publishable_b6n9mTCokg0hRA6ni54oGQ_D9PkHATz';
const params = new URLSearchParams(location.search);
const slug = params.get('s');
const admin = params.get('admin') === '1' && !slug;
const client = createClient(API, KEY, {
  auth: { storageKey: 'otd-surveys-admin', persistSession: admin, autoRefreshToken: admin, detectSessionInUrl: admin }
});
const app = document.querySelector('#app');
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
const types = { text:'Short answer', textarea:'Long answer', email:'Email', number:'Number', date:'Date', radio:'Multiple choice', select:'Dropdown', checkbox:'Checkboxes', rating:'Rating (1–5)', matrix:'Rating Matrix' };
const choiceTypes = new Set(['radio','select','checkbox']);
const passwordErrors = { unavailable:'This survey is closed or the link is no longer available.', password_required:'Enter the password to open this survey.', incorrect_password:'The survey password is incorrect.', try_later:'Too many incorrect attempts. Please try again in a few minutes.' };

function message(id, text, kind = 'error') {
  const element = $(id);
  if (!element) return;
  element.textContent = text || '';
  element.className = kind;
  element.hidden = !text;
}

async function rpc(name, args = {}) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message || 'The request could not be completed.');
  return data;
}

function center(title, text, link = false) {
  app.innerHTML = `<section class="panel centered"><p class="eyebrow">ON THE DIME TIMING</p><h1>${esc(title)}</h1><p>${esc(text)}</p>${link ? '<a class="button secondary" href="/">Return to OTD</a>' : ''}</section>`;
}

let surveyPassword = null;
async function openSurvey() {
  const survey = await rpc('otd_survey_get', { p_slug: slug, p_password: surveyPassword });
  if (survey.error) {
    if (['password_required', 'incorrect_password', 'try_later'].includes(survey.error)) return passwordGate(survey.error);
    return center('Survey unavailable', passwordErrors[survey.error] || 'This survey is unavailable.', true);
  }
  renderRespondent(survey);
}

function passwordGate(error) {
  surveyPassword = null;
  app.innerHTML = `<section class="panel login"><p class="eyebrow">PRIVATE SURVEY</p><h1>Enter survey password</h1><p>This form is protected. Enter the password provided by On The Dime Timing.</p>
    <form id="unlock"><label class="field">Survey password<input id="access-password" type="password" autocomplete="off" maxlength="72" required autofocus></label>
    <div id="unlock-error" role="alert" hidden></div><button class="primary submit" type="submit">Open survey</button></form></section>`;
  if (error !== 'password_required') message('unlock-error', passwordErrors[error]);
  $('unlock').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    surveyPassword = $('access-password').value;
    $('access-password').value = '';
    try { await openSurvey(); }
    catch (err) {
      surveyPassword = null;
      message('unlock-error', err.message);
      button.disabled = false;
    }
  });
}

function matrixField(q) {
  const labels = ['Poor','Fair','Good','Very good','Excellent','N/A'];
  const values = [1,2,3,4,5,'N/A'];
  return `<p class="hint">Choose one per row. 1 = Poor, 5 = Excellent. Choose N/A if it doesn’t apply.</p>
    <div class="matrix-line matrix-head" aria-hidden="true"><span>Category</span>${labels.map(l=>`<span>${l}</span>`).join('')}</div>
    ${q.options.map((row,i)=>`<div class="matrix-line" role="group" aria-label="${esc(row)}"><strong>${esc(row)}</strong>
      ${values.map((v,j)=>`<label title="${labels[j]}"><small>${v}</small><input type="radio" aria-label="${esc(row)} — ${labels[j]}" name="${esc(q.id)}.${i}" value="${v}" ${q.required?'required':''}></label>`).join('')}</div>`).join('')}`;
}

function matrixAnswer(q,data) {
  const entries = [];
  for (const [i,row] of q.options.entries()) {
    const v = data.get(`${q.id}.${i}`);
    if (v !== null) entries.push([row,v==='N/A'?v:Number(v)]);
  }
  return entries.length ? Object.fromEntries(entries) : null;
}

function responseFields(row) {
  return row.questions.flatMap(q => {
    const answer = row.answers?.[q.id];
    if (q.type !== 'matrix') return [{key:q.id,label:q.label,value:answerText(answer)}];
    return q.options.map(category=>({
      key:JSON.stringify([q.id,category]), label:`${q.label} — ${category}`,
      value:answer && Object.hasOwn(answer,category)?answer[category]:''
    }));
  });
}

function matrixSummary(survey,rows) {
  const groups = new Map();
  for (const record of [survey,...rows]) {
    for (const q of record.questions) {
      if (q.type !== 'matrix') continue;
      if (!groups.has(q.id)) groups.set(q.id,{title:q.label,stats:new Map()});
      const {stats} = groups.get(q.id);
      for (const row of q.options) {
        if (!stats.has(row)) stats.set(row,{sum:0,n:0,na:0});
        const stat = stats.get(row);
        const v = record.answers?.[q.id]?.[row];
        if (typeof v==='number') { stat.sum+=v; stat.n++; }
        else if (v==='N/A') stat.na++;
      }
    }
  }
  return [...groups.values()].map(({title,stats})=>`<section class="matrix-summary"><h3>${esc(title)}</h3>
    <p class="hint">Average out of 5 across all responses. N/A and skipped rows are excluded.</p>
    ${[...stats].map(([row,s])=>`<div><strong>${esc(row)}</strong><span>${s.n?(s.sum/s.n).toFixed(2)+' / 5':'—'} · ${s.n} rated · ${s.na} N/A</span></div>`).join('')}</section>`).join('');
}

async function allResponses(id,first) {
  const rows = new Map();
  for (let offset=0;;offset+=100) {
    const page = offset===0 && first ? first : await rpc('otd_survey_admin_responses',{p_id:id,p_offset:offset});
    for (const row of page) rows.set(row.id,row);
    if (page.length<100) return [...rows.values()];
  }
}

function questionMarkup(q) {
  const name = esc(q.id);
  const required = q.required ? ' required' : '';
  let field;
  if (q.type === 'matrix') field = matrixField(q);
  else if (q.type === 'textarea') {
    field = `<textarea name="${name}" rows="4" maxlength="4000"${required}></textarea>`;
  } else if (q.type === 'select') {
    field = `<select name="${name}"${required}><option value="">Choose an option</option>${q.options.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
  } else if (choiceTypes.has(q.type) || q.type === 'rating') {
    const values = q.type === 'rating' ? ['1','2','3','4','5'] : q.options;
    const input = q.type === 'checkbox' ? 'checkbox' : 'radio';
    field = `<div class="${q.type === 'rating' ? 'ratings' : 'choices'}">${values.map(o => `<label class="choice${q.type === 'rating' ? ' rating' : ''}"><input type="${input}" name="${name}" value="${esc(o)}"${input === 'radio' ? required : ''}>${esc(o)}</label>`).join('')}</div>`;
  } else {
    const type = ['text','email','number','date'].includes(q.type) ? q.type : 'text';
    field = `<input name="${name}" type="${type}" maxlength="500"${type === 'number' ? ' step="any"' : ''}${required}>`;
  }
  return `<fieldset class="question"><legend>${esc(q.label)}${q.required ? '<span class="required"> *</span>' : ''}</legend>${field}</fieldset>`;
}

function renderRespondent(survey) {
  app.innerHTML = `<section class="panel"><p class="eyebrow">SURVEYS &amp; FORMS</p><h1>${esc(survey.title)}</h1>
    <p class="description">${esc(survey.description)}</p>${survey.questions.some(q => q.required) ? '<p class="hint"><span class="required">*</span> Required question</p>' : ''}
    <form id="respondent">${survey.questions.map(questionMarkup).join('')}<div id="response-error" role="alert" hidden></div>
    <button class="primary submit" type="submit">Submit response</button></form></section>`;
  document.title = survey.title + ' | OTD Surveys';
  $('respondent').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const answers = {};
    for (const q of survey.questions) {
      const value = q.type === 'matrix' ? matrixAnswer(q,data) : q.type === 'checkbox' ? data.getAll(q.id) : data.get(q.id);
      if (q.required && (value == null || value === '' || (Array.isArray(value) && value.length === 0))) {
        message('response-error', 'Please answer: ' + q.label);
        return;
      }
      if (value !== null && value !== '' && (!Array.isArray(value) || value.length)) {
        answers[q.id] = ['number','rating'].includes(q.type) ? Number(value) : value;
      }
    }
    const button = event.submitter;
    button.disabled = true;
    message('response-error', '');
    try {
      const result = await rpc('otd_survey_submit', { p_slug:slug, p_password:surveyPassword, p_answers:answers });
      if (!result.success) throw new Error(passwordErrors[result.error] || 'This survey is unavailable.');
      surveyPassword = null;
      center('Thank you!', 'Your response has been submitted to On The Dime Timing.', true);
    } catch (err) {
      message('response-error', err.message);
      button.disabled = false;
    }
  });
}

function renderLogin() {
  app.innerHTML = `<section class="panel login"><p class="eyebrow">SURVEY DASHBOARD</p><h1>Sign in</h1><p>Use your OTD account to create surveys and review responses.</p>
    <form id="login-form">
      <label class="field">Email address<input name="email" type="email" autocomplete="username" required></label>
      <label class="field">Account password<input name="password" type="password" autocomplete="current-password"></label>
      <div id="login-error" role="alert" hidden></div>
      <button class="primary submit" type="submit">Sign in</button>
      <button class="secondary submit" id="email-link" type="button">Email me a sign-in link</button>
    </form></section>`;
  const form = $('login-form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.submitter.disabled = true;
    const values = new FormData(form);
    try {
      const {error} = await client.auth.signInWithPassword({email:String(values.get('email')).trim(),password:String(values.get('password'))});
      if (error) throw error;
      await loadDashboard();
    } catch (err) { message('login-error', err.message); event.submitter.disabled = false; }
  });
  $('email-link').addEventListener('click', async event => {
    if (!form.elements.email.reportValidity()) return;
    event.target.disabled = true;
    try {
      const {error} = await client.auth.signInWithOtp({ email:form.elements.email.value.trim(),
        options:{shouldCreateUser:false,emailRedirectTo:location.origin + '/surveys/?admin=1'} });
      if (error) throw error;
      message('login-error', 'Check your email for the sign-in link.', 'success');
    } catch (err) { message('login-error',err.message); }
    finally { event.target.disabled = false; }
  });
}

let forms = [];
let current = null;
let questionDraft = [];
let responsePage = 0;
let responseRequest = 0;

function surveyURL(form) { return location.origin + '/surveys/?s=' + encodeURIComponent(form.slug); }
function question() { return {id:crypto.randomUUID(),label:'',type:'text',required:true,options:[]}; }

async function loadDashboard() {
  try {
    forms = await rpc('otd_survey_admin_list');
  } catch (err) {
    await client.auth.signOut();
    renderLogin();
    message('login-error','This account does not have access to the private survey dashboard.');
    return;
  }
  renderDashboard();
}

function renderDashboard() {
  app.innerHTML = `<div class="heading"><div><p class="eyebrow">PRIVATE DASHBOARD</p><h1>Surveys &amp; Forms</h1></div><div class="actions">
    <button id="new-form" class="primary">+ Create survey</button><button id="sign-out" class="secondary">Sign out</button>
  </div></div><div class="grid"><aside class="panel"><h2>Your surveys</h2><div class="survey-list" id="survey-list"></div></aside><section id="workspace" class="panel"></section></div>`;
  $('new-form').onclick = () => editForm(null);
  $('sign-out').onclick = async () => { await client.auth.signOut(); renderLogin(); };
  renderList();
  if (current && forms.some(f => f.id === current.id)) editForm(current.id);
  else $('workspace').innerHTML = '<div class="empty"><h2>Select or create a survey</h2><p>Build a form, share its link and review submitted responses.</p></div>';
}

function renderList() {
  $('survey-list').innerHTML = forms.length ? forms.map(f => `<button class="survey-row${current?.id===f.id?' active':''}" data-form="${esc(f.id)}"><strong>${esc(f.title)}</strong><span>${f.enabled?'Published':'Draft'} · ${f.response_count} response${f.response_count===1?'':'s'}${f.locked?' · Password protected':''}</span></button>`).join('')
    : '<p class="hint">No surveys yet.</p>';
  $('survey-list').querySelectorAll('[data-form]').forEach(b => b.onclick = () => editForm(b.dataset.form));
}

function editForm(id) {
  responseRequest++;
  current = id ? forms.find(f => f.id === id) : null;
  questionDraft = current ? structuredClone(current.questions) : [question()];
  renderList();
  $('workspace').innerHTML = `<div class="heading"><div><h2>${current?'Edit survey':'Create survey'}</h2>${current? `<span class="badge ${current.enabled?'live':''}">${current.enabled?'Published':'Draft'}</span>` : ''}</div>
    ${current ? '<div class="actions"><button id="responses" class="secondary">View responses ('+current.response_count+')</button><button id="copy-link" class="secondary">Copy link</button></div>' : ''}</div>
    <form id="editor"><label class="field">Survey title<input id="title" maxlength="160" required value="${esc(current?.title)}"></label>
    <label class="field">Description or instructions<textarea id="description" maxlength="4000">${esc(current?.description)}</textarea></label>
    <h3>Questions</h3><div id="questions"></div><button id="add-question" type="button" class="secondary">+ Add question</button>
    <div class="lock-box"><h3>Access settings</h3><label class="checkbox"><input type="checkbox" id="locked" ${current?.locked?'checked':''}> Require a survey password</label>
      <div id="password-field"><label class="field">${current?.locked?'Change survey password (optional)':'Survey password'}<input type="password" id="survey-password" minlength="8" maxlength="72" autocomplete="new-password"></label><p class="hint">Share the password separately with people who should fill out the form. Leave blank to keep the existing password.</p></div>
      <label class="checkbox"><input type="checkbox" id="enabled" ${current?.enabled?'checked':''}> Allow responses (publish survey)</label>
      <p class="hint">Published surveys appear on the Surveys page. Password-protected surveys show their title and require a password to open.</p>
    </div><div id="editor-message" role="alert" hidden></div><div class="actions"><button class="primary" type="submit">Save survey</button>${current?.enabled?`<a class="button secondary" href="${esc(surveyURL(current))}" target="_blank" rel="noopener">Open public survey ↗</a>`:''}</div></form>`;
  if (current) {
    $('responses').onclick = () => showResponses(current.id);
    $('copy-link').onclick = async () => {
      try { await navigator.clipboard.writeText(surveyURL(current)); message('editor-message','Survey link copied.','success'); }
      catch { message('editor-message','Survey link: '+surveyURL(current),'success'); }
    };
  }
  function lockFields() {
    $('password-field').hidden = !$('locked').checked;
    $('survey-password').required = $('locked').checked && !current?.locked;
    if (!$('locked').checked) $('survey-password').value = '';
  }
  $('locked').onchange = lockFields;
  lockFields();
  $('add-question').onclick = () => {
    collectQuestions();
    if (questionDraft.length>=50) return message('editor-message','You can add up to 50 questions.');
    questionDraft.push(question());
    renderQuestions();
  };
  $('editor').onsubmit = saveForm;
  renderQuestions();
}

function collectQuestions() {
  questionDraft = Array.from($('questions').querySelectorAll('.question-editor')).map(card => ({
    id:card.dataset.id,label:card.querySelector('.q-label').value.trim(),type:card.querySelector('.q-type').value,
    required:card.querySelector('.q-required').checked,
    options:(card.querySelector('.q-options')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean)
  }));
}

function renderQuestions() {
  $('questions').innerHTML = questionDraft.map((q,index) => `<div class="question-editor" data-id="${esc(q.id)}">
    <div class="question-top"><strong>Question ${index+1}</strong><div class="actions">
      <button class="quiet" type="button" data-move="-1" aria-label="Move question up" ${index===0?'disabled':''}>↑</button>
      <button class="quiet" type="button" data-move="1" aria-label="Move question down" ${index===questionDraft.length-1?'disabled':''}>↓</button>
      <button class="quiet" type="button" data-remove ${questionDraft.length===1?'disabled':''}>Remove</button></div></div>
    <div class="editor-row"><label class="field">Question<input class="q-label" required maxlength="300" value="${esc(q.label)}"></label><label class="field">Answer type<select class="q-type">${Object.entries(types).map(([value,label])=>`<option value="${value}" ${q.type===value?'selected':''}>${label}</option>`).join('')}</select></label></div>
    <label class="field" ${choiceTypes.has(q.type)||q.type==='matrix'?'':'hidden'}>${q.type==='matrix'?'Categories (one per line, 2–30)':'Options (one per line)'}<textarea class="q-options" rows="3">${esc((q.options||[]).join('\n'))}</textarea></label>
    ${q.type==='matrix'?'<p class="hint">Poor · Fair · Good · Very good · Excellent · N/A. Required means every row must have a selection.</p>':''}
    <label class="checkbox"><input type="checkbox" class="q-required" ${q.required?'checked':''}> Required</label></div>`).join('');
  $('questions').querySelectorAll('.question-editor').forEach((card,index) => {
    card.querySelector('.q-type').onchange = () => { collectQuestions(); renderQuestions(); };
    card.querySelector('[data-remove]').onclick = () => { collectQuestions(); questionDraft.splice(index,1); renderQuestions(); };
    card.querySelectorAll('[data-move]').forEach(b => b.onclick = () => {
      collectQuestions(); const to = index + Number(b.dataset.move);
      [questionDraft[index],questionDraft[to]] = [questionDraft[to],questionDraft[index]]; renderQuestions();
    });
  });
}

async function saveForm(event) {
  event.preventDefault();
  collectQuestions();
  for (const q of questionDraft) {
    if ((choiceTypes.has(q.type)||q.type==='matrix') && (q.options.length<2 || q.options.length>30 || new Set(q.options).size!==q.options.length)) {
      return message('editor-message','Enter 2–30 distinct options for '+q.label+'.');
    }
  }
  const pass = $('survey-password').value;
  const locked = $('locked').checked;
  const passwordMode = locked ? (pass?'set':'keep') : 'remove';
  if (locked && !current?.locked && !pass) return message('editor-message','Enter a survey password.');
  if (passwordMode==='set' && (pass.length<8 || new TextEncoder().encode(pass).length>72)) return message('editor-message','Use a password of at least 8 characters and at most 72 bytes.');
  event.submitter.disabled = true;
  try {
    const result = await rpc('otd_survey_admin_save',{
      p_id:current?.id||null,p_title:$('title').value.trim(),p_description:$('description').value,
      p_questions:questionDraft,p_enabled:$('enabled').checked,p_password_mode:passwordMode,p_password:passwordMode==='set'?pass:null
    });
    forms = await rpc('otd_survey_admin_list');
    editForm(result.id);
    message('editor-message',result.enabled?'Survey saved and ready to share.':'Survey draft saved.','success');
  } catch (err) { message('editor-message',err.message); event.submitter.disabled = false; }
}

function answerText(value) {
  if (Array.isArray(value)) return value.join(', ');
  return value == null ? '' : String(value);
}

async function showResponses(id, page = 0) {
  const request = ++responseRequest;
  current = forms.find(f=>f.id===id);
  responsePage = page;
  renderList();
  const responseCount = current.response_count;
  $('workspace').innerHTML = `<div class="heading"><div><p class="eyebrow">RESPONSES</p><h2>${esc(current.title)}</h2><p>${responseCount} response${responseCount===1?'':'s'}</p></div>
    <div class="actions"><button id="edit" class="secondary">Edit survey</button><button id="refresh-responses" class="secondary">Refresh</button><button id="export" class="primary">Export CSV</button></div></div>
    <div id="result-message" role="alert" hidden></div><div id="matrix-summary"></div><div id="response-list" class="loading">Loading responses…</div><div id="pagination" class="actions"></div>`;
  $('edit').onclick = () => editForm(id);
  $('refresh-responses').onclick = async () => {
    try { forms = await rpc('otd_survey_admin_list'); await showResponses(id); }
    catch (err) { message('result-message',err.message); }
  };
  $('export').onclick = event => exportResponses(id,event.target);
  try {
    const rows = await rpc('otd_survey_admin_responses',{p_id:id,p_offset:page*100});
    if (request !== responseRequest) return;
    $('response-list').className = '';
    $('response-list').innerHTML = rows.length ? rows.map(row => `<article class="result-card"><time>${esc(new Date(row.submitted_at).toLocaleString())}</time><dl>${responseFields(row).map(q=>`<dt>${esc(q.label)}</dt><dd>${esc(q.value||'—')}</dd>`).join('')}</dl></article>`).join('') : '<div class="empty">No responses have been submitted yet.</div>';
    $('pagination').innerHTML = `<button class="secondary" id="prev-page" ${page===0?'disabled':''}>Previous</button><button class="secondary" id="next-page" ${rows.length<100?'disabled':''}>Next</button><span class="hint">Page ${page+1}</span>`;
    $('prev-page').onclick = () => showResponses(id,responsePage-1);
    $('next-page').onclick = () => showResponses(id,responsePage+1);
    if (current.questions.some(q=>q.type==='matrix') || rows.some(r=>r.questions.some(q=>q.type==='matrix'))) {
      const all = await allResponses(id,page===0?rows:null);
      if (request===responseRequest) $('matrix-summary').innerHTML = matrixSummary(current,all);
    }
  } catch (err) { if(request===responseRequest) message('result-message',err.message); }
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(text)) text = "'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}

async function exportResponses(id,button) {
  button.disabled = true;
  try {
    const survey = forms.find(f=>f.id===id);
    const rows = await allResponses(id);
    const questions = new Map(responseFields(survey).map(f=>[f.key,f.label]));
    const records = rows.map(row=>{
      const fields = responseFields(row);
      for (const f of fields) if (!questions.has(f.key)) questions.set(f.key,f.label);
      return new Map(fields.map(f=>[f.key,f.value]));
    });
    const columns = [...questions.keys()];
    const csv = [['Submitted at',...questions.values()],...rows.map((r,i)=>[r.submitted_at,...columns.map(key=>records[i].get(key))])].map(row=>row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url; link.download=(survey.title.replace(/[^a-z0-9]+/gi,'-')||'survey')+'-responses.csv';
    link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch(err) { message('result-message',err.message); }
  finally { button.disabled=false; }
}

async function start() {
  app.classList.toggle('public',!admin);
  if (slug) {
    $('admin-link').hidden = true;
    if (!/^[a-f0-9-]{36}$/i.test(slug)) return center('Survey unavailable','This survey link is invalid.',true);
    try { await openSurvey(); } catch (err) { center('Unable to load survey',err.message,true); }
  } else if (admin) {
    $('admin-link').hidden = true;
    const {data:{session}} = await client.auth.getSession();
    if (session) await loadDashboard(); else renderLogin();
  } else {
    app.replaceChildren($('public-home').content.cloneNode(true));
    const list = $('public-surveys');
    try {
      const surveys = await rpc('otd_survey_directory');
      if (!surveys.length) {
        list.textContent = 'There are no open surveys right now. Please check back later.';
        return;
      }
      list.innerHTML = surveys.map(form => `<a class="survey-row" style="text-decoration:none" href="${esc(surveyURL(form))}">
        <strong>${esc(form.title)}</strong><span>${form.locked?'Password required · ':''}Open survey →</span>
      </a>`).join('');
    } catch {
      list.innerHTML = 'We couldn’t load the surveys. <a href="/surveys/">Try again</a>';
    }
  }
}

start().catch(error=>center('Unable to load surveys',error.message,true));
