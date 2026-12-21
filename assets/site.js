function addSurveyLinks() {
  for (const selector of ['#nav', '.cta']) {
    const area = document.querySelector(selector);
    const contact = area?.querySelector('a[href="contact"], a[href="/contact/"], a[href="/contact"]');
    if (!contact || area.querySelector('a[href="/surveys/"]')) continue;
    const link = document.createElement('a');
    link.href = '/surveys/';
    link.textContent = 'Surveys';
    if (selector === '.cta') {
      link.className = 'btn outline';
      const buttons = document.createElement('div');
      buttons.style.cssText = 'display:flex;justify-content:center;flex-wrap:wrap;gap:12px';
      contact.before(buttons);
      buttons.append(contact, link);
    } else {
      contact.before(link);
    }
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addSurveyLinks);
else addSurveyLinks();

function festivalActions(name, registration) {
  if (String(name || '').trim().toLowerCase() !== 'the merriest night') return registration;
  return `<div class="buttons" style="margin:0">${registration}<a class="btn orange" href="https://onthedimetiming.com/tmn/">View Festival Program</a></div>`;
}
const $=s=>document.querySelector(s);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const validUrl=s=>{try{let u=new URL(s,document.baseURI);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};if(document.querySelector('#year'))document.querySelector('#year').textContent=new Date().getFullYear();$('#menu')?.addEventListener('click',()=>{let open=$('#nav').classList.toggle('open');$('#menu').setAttribute('aria-expanded',String(open))});async function init(){try{const response=await fetch(new URL('content.json',document.baseURI),{cache:'no-store'});if(!response.ok)throw new Error('Could not fetch content.json');const config=await response.json();const news=config.news||{};if($('#news-heading')&&news.heading)$('#news-heading').textContent=news.heading;if($('#news-intro')&&news.intro)$('#news-intro').textContent=news.intro;if($('#news-eyebrow')&&news.eyebrow)$('#news-eyebrow').textContent=news.eyebrow;if($('#news-items')&&Array.isArray(news.items))$('#news-items').innerHTML=news.items.map(item=>`<article>${item.image?`<img class="otd-news-image" src="${esc(new URL(item.image,document.baseURI).href)}" alt="${esc(item.title)}" loading="lazy">`:``}<h3>${esc(item.title)}</h3><p>${esc(item.description)}</p></article>`).join('');const races=config.featuredRaces||[];if($('#race-cards'))$('#race-cards').innerHTML=races.map(r=>`<article class="race"><img src="${esc(new URL(r.image,document.baseURI).href)}" alt="${esc(r.title)}"><div class="race-content"><span class="kicker">${esc(r.tag)}</span><h3>${esc(r.title)}</h3><p>${esc(r.description)}</p>${festivalActions(r.title,validUrl(r.link)?`<a class="btn orange" href="${esc(validUrl(r.link))}" target="_blank" rel="noopener">Register Now ↗</a>`:'')}</div></article>`).join('');if($('#pricing-extras'))$('#pricing-extras').innerHTML=(config.pricing?.extras||[]).map(x=>`<article class="extra-card"><h3>${esc(x.name)}</h3><strong>${esc(x.price)}</strong><p>${esc(x.detail)}</p></article>`).join('');if($('#pricing-intro'))$('#pricing-intro').textContent=config.pricing?.intro||'Contact us for pricing.';if($('#pricing-packages'))$('#pricing-packages').innerHTML=(config.pricing?.packages||[]).map(p=>`<article class="package-card"><span class="kicker">${esc(p.capacity)}</span><h3>${esc(p.name)}</h3><div class="package-price">${esc(p.price)}</div><h4>Included</h4><ul>${(p.features||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul><h4>Organizer provides</h4><ul>${(p.organizer||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul></article>`).join('')}catch(e){console.warn('Optional site content could not load:',e);if($('#race-cards'))$('#race-cards').innerHTML='<p>Event details are temporarily unavailable. <a href="https://runsignup.com/Race/NJ/Blackwood/TheMerriestNight">View The Merriest Night registration</a>.</p>'}}init();

