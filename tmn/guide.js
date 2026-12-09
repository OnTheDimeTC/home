import { displayTime, orderedSchedule, scheduleStatus } from './schedule.js';

const select = selector => document.querySelector(selector);
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const makeLink = (text, href, className = 'button') => {
  const anchor = make('a', text, className);
  anchor.href = href;
  return anchor;
};
const imageUrl = path => {
  try {
    const url = new URL(path, import.meta.url);
    return url.origin === location.origin && /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};
const date = select('.hero time').dateTime;
const sections = select('#sections');
const quickLinks = select('.quick-links');
const viewer = select('#map-viewer');
const stage = select('.map-stage');
const mapImage = select('#map-image');
const zoomIn = select('#zoom-in');
const zoomOut = select('#zoom-out');
let fitWidth = 0;
let zoom = 1;
let drag;

function setZoom(value) {
  if (!fitWidth) return;
  const previous = zoom;
  const centerX = stage.scrollLeft + stage.clientWidth / 2;
  const centerY = stage.scrollTop + stage.clientHeight / 2;
  zoom = Math.min(8, Math.max(1, value));
  mapImage.style.width = Math.round(fitWidth * zoom) + 'px';
  stage.scrollLeft = centerX * zoom / previous - stage.clientWidth / 2;
  stage.scrollTop = centerY * zoom / previous - stage.clientHeight / 2;
  zoomIn.disabled = zoom >= 8;
  zoomOut.disabled = zoom <= 1;
}

function fitMap() {
  fitWidth = Math.min(mapImage.naturalWidth, stage.clientWidth,
    stage.clientHeight * mapImage.naturalWidth / mapImage.naturalHeight);
  setZoom(1);
  stage.scrollTo(0, 0);
}

mapImage.addEventListener('load', fitMap);
mapImage.addEventListener('error', () => {
  select('#map-help').textContent = 'The map could not load. Close it and try again.';
});
zoomIn.addEventListener('click', () => setZoom(zoom * 1.5));
zoomOut.addEventListener('click', () => setZoom(zoom / 1.5));
select('#zoom-fit').addEventListener('click', fitMap);
select('#map-close').addEventListener('click', () => viewer.close());
window.addEventListener('resize', () => {
  if (viewer.open && mapImage.naturalWidth) fitMap();
});
stage.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  drag = { x: event.clientX + stage.scrollLeft, y: event.clientY + stage.scrollTop };
  stage.setPointerCapture(event.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', event => {
  if (!drag) return;
  stage.scrollLeft = drag.x - event.clientX;
  stage.scrollTop = drag.y - event.clientY;
});
stage.addEventListener('lostpointercapture', () => {
  drag = undefined;
  stage.classList.remove('dragging');
});

function mapLink(map, label = map.title) {
  const url = map.image && imageUrl(map.image);
  if (!url) return make('p', map.title + ' · ' + (map.description || 'Map coming soon.'), 'muted');
  const link = makeLink(label, url);
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !viewer.showModal) return;
    event.preventDefault();
    select('#map-title').textContent = map.title;
    select('#map-help').textContent = 'Use + and − to zoom. Swipe, drag, or use the arrow keys to pan.';
    select('#map-original').href = url;
    mapImage.alt = map.description || map.title;
    fitWidth = 0;
    zoom = 1;
    zoomIn.disabled = zoomOut.disabled = true;
    viewer.showModal();
    mapImage.style.width = '0px';
    mapImage.src = url;
    if (mapImage.complete && mapImage.naturalWidth) fitMap();
  });
  return link;
}

function addSection(id, title, shortTitle, open = false) {
  const details = make('details', '', 'guide-section');
  details.id = id;
  details.open = open;
  const content = make('div', '', 'section-content');
  details.append(make('summary', title), content);
  sections.append(details);
  quickLinks.append(makeLink(shortTitle, '#' + id));
  return content;
}

function eventRows(items) {
  const list = make('ul', '', 'rows');
  for (const item of items) {
    const row = make('li', '', item.major ? 'row major' : 'row');
    const time = make('time', displayTime(item.start));
    time.dateTime = date + 'T' + item.start;
    const info = make('div');
    info.append(make('strong', item.title));
    if (item.location) info.append(make('p', item.location, 'muted'));
    if (item.description) info.append(make('p', item.description));
    row.append(time, info);
    list.append(row);
  }
  return list;
}

function showProgram(items) {
  const section = addSection('program', 'Festival Program', 'Program', true);
  const live = make('div', '', 'live-times');
  const now = make('div');
  const next = make('div');
  live.append(now, next);
  function update() {
    const state = scheduleStatus(items, date);
    live.hidden = !state;
    if (!state) return;
    for (const [block, entries, heading, empty] of [
      [now, state.now, 'Happening Now', 'No new activity is scheduled to begin this minute.'],
      [next, state.next, 'Up Next', 'There are no further activities on today’s schedule.']
    ]) {
      const lines = entries.map(item => displayTime(item.start) + ' · ' + item.title).join('\n');
      const signature = lines || empty;
      if (block.dataset.display === signature) continue;
      block.dataset.display = signature;
      block.replaceChildren(make('h3', heading), ...(lines ? lines.split('\n').map(line => make('p', line)) : [make('p', empty)]));
    }
  }
  update();
  setInterval(update, 1000);
  document.addEventListener('visibilitychange', update);
  section.append(make('p', 'All activities are listed in Eastern Time.', 'muted'), live,
    items.length ? eventRows(items) : make('p', 'Festival schedule coming soon.'));
}

function mapList(parent, maps, description = false) {
  const links = make('div', '', 'map-links');
  for (const map of maps) links.append(mapLink(map));
  parent.append(links);
  if (description && maps[0]?.image && maps[0].description) {
    parent.append(make('p', maps[0].description, 'map-description muted'));
  }
}

function vendorRows(items) {
  const list = make('ul', '', 'rows');
  for (const item of items) {
    const row = make('li', '', 'row');
    const info = make('div');
    info.append(make('strong', item.name), make('p', item.description || 'Product details coming soon.', 'muted'));
    if (item.street) info.append(make('p', item.street, 'muted'));
    row.append(make('span', '#' + item.locationNumber, 'location'), info);
    list.append(row);
  }
  return list;
}

function showVendors(items) {
  const section = addSection('vendors', 'North Pole Mainstreet', 'Vendors');
  section.append(make('p', 'Vendors are listed by booth number. Match the number to the festival grounds map to find a vendor on North Pole Mainstreet.'));
  const label = make('label', 'Search the vendor directory', 'search-label');
  label.htmlFor = 'vendor-search';
  const input = make('input');
  input.type = 'search';
  input.id = label.htmlFor;
  input.placeholder = 'Search by vendor name, product, or booth number';
  const results = make('div');
  const count = make('p', '', 'muted');
  count.setAttribute('role', 'status');
  const sorted = [...items].sort((a, b) => Number(a.locationNumber) - Number(b.locationNumber));
  const normalize = value => String(value).toLowerCase().replace(/[’']/g, '').replace(/^#/, '');
  const search = () => {
    const query = normalize(input.value.trim());
    const found = sorted.filter(item => /^\d+$/.test(query)
      ? Number(query) === Number(item.locationNumber)
      : normalize([item.name, item.description].join(' ')).includes(query));
    count.textContent = query ? found.length + (found.length === 1 ? ' vendor found' : ' vendors found') : '';
    results.replaceChildren(found.length ? vendorRows(found) : make('p', query ? 'No vendors match your search. Try a product name or booth number.' : 'Vendor directory coming soon.'));
  };
  input.addEventListener('input', search);
  section.append(label, input, count, results);
  search();
}

function followHash() {
  const target = document.getElementById(location.hash.slice(1));
  if (!target || target.hidden) return;
  if (target.matches('details')) target.open = true;
  target.scrollIntoView();
}

async function init() {
  const status = select('#load-status');
  try {
    const response = await fetch(new URL('./guide.json', import.meta.url), { cache: 'no-cache' });
    if (!response.ok) throw new Error('Guide data unavailable');
    const data = await response.json();
    const enabled = id => data.sections?.[id] !== false;
    const items = orderedSchedule(data.schedule || []);
    const maps = data.festivalMaps || [];
    const food = data.food || [];
    const announcements = (data.announcements || []).filter(item => item.active && item.message?.trim());
    if (enabled('announcements') && announcements.length) {
      const banner = select('#announcements');
      banner.append(make('h2', 'Festival Announcements'));
      for (const item of announcements) banner.append(make('p', item.message));
      banner.hidden = false;
    }
    if (enabled('program')) showProgram(items);
    if (enabled('maps')) {
      const section = addSection('maps', 'Festivities Maps', 'Festivities Maps');
      const graphic = make('div');
      const interactive = make('div');
      const grounds = maps[0];
      const graphicUrl = grounds?.image && imageUrl(grounds.image);
      if (graphicUrl) {
        const enlarge = mapLink(grounds);
        enlarge.className = 'grounds-preview';
        enlarge.setAttribute('aria-label', 'Enlarge the festival grounds graphic');
        const preview = make('img');
        preview.alt = grounds.title;
        preview.loading = 'lazy';
        preview.src = graphicUrl;
        enlarge.replaceChildren(preview);
        graphic.append(enlarge);
        if (grounds.description) graphic.append(make('p', grounds.description, 'map-description muted'));
      } else {
        mapList(graphic, grounds ? [grounds] : [{ title: 'Festival Grounds Map' }]);
      }
      section.append(graphic, interactive);
      const googleLinks = make('div', '', 'map-links');
      googleLinks.append(makeLink('Directions to Timber Creek Park',
        'https://maps.app.goo.gl/5qSsFWfaJSRv2Vk86'));
      if (/^https:\/\/(?:www\.)?google\.com\/maps\/d\//i.test(data.googleFestivalMap || '')) {
        const fullMap = makeLink('View the interactive map in Google My Maps', data.googleFestivalMap);
        const mapId = new URL(data.googleFestivalMap).searchParams.get('mid');
        if (mapId) {
          const details = section.closest('details');
          function loadFestivalMap() {
            if (!details.open) return;
            const frame = make('iframe', '', 'festival-map');
            frame.title = 'Interactive Merriest Night festivities map';
            frame.src = 'https://www.google.com/maps/d/u/0/embed?' +
              new URLSearchParams({ mid: mapId, ehbc: '2E312F', noprof: '1' });
            frame.allowFullscreen = true;
            interactive.prepend(frame);
            details.removeEventListener('toggle', loadFestivalMap);
          }
          details.addEventListener('toggle', loadFestivalMap);
          if (graphicUrl) {
            const controls = make('div', '', 'map-switch');
            controls.setAttribute('role', 'group');
            controls.setAttribute('aria-label', 'Festival map view');
            const liveButton = make('button', 'View Interactive Map');
            const graphicButton = make('button', 'View Festival Grounds Graphic');
            function selectView(showGraphic) {
              graphic.hidden = !showGraphic;
              interactive.hidden = showGraphic;
              graphicButton.setAttribute('aria-pressed', String(showGraphic));
              liveButton.setAttribute('aria-pressed', String(!showGraphic));
            }
            liveButton.addEventListener('click', () => selectView(false));
            graphicButton.addEventListener('click', () => selectView(true));
            controls.append(liveButton, graphicButton);
            section.prepend(controls);
            selectView(false);
          }
        }
        interactive.append(fullMap);
      }
      if (maps.length > 1) mapList(section, maps.slice(1));
      section.append(googleLinks);
    }
    if (enabled('vendors')) {
      const marketFood = food.filter(item => item.street === 'North Pole Mainstreet');
      showVendors([...(data.vendors || []), ...marketFood]);
    }
    if (enabled('food')) {
      const section = addSection('food', 'Food & Refreshments', 'Food & Drinks');
      if (data.hotChocolate) {
        const callout = make('div', '', 'cocoa');
        callout.append(make('strong', 'Complimentary Hot Chocolate'), make('p', data.hotChocolate));
        section.append(callout);
      }
      section.append(food.length ? vendorRows(food) : make('p', 'Food information coming soon.'));
    }
    if (enabled('races')) {
      const section = addSection('races', 'Races & Course Maps', 'Races & Courses');
      if (data.raceNote) {
        const mascot = make('img', '', 'race-mascot');
        Object.assign(mascot, { src: new URL('./media/daisy.png', import.meta.url).href, width: 70, height: 70, loading: 'lazy', alt: '' });
        section.append(mascot, make('p', data.raceNote));
      }
      const races = items.filter(item => item.race);
      section.append(make('p', 'Race start times are listed in Eastern Time. Check the starting location for your race before you line up.', 'muted'),
        races.length ? eventRows(races) : make('p', 'Race start times coming soon.'));
      mapList(section, data.courseMaps?.length ? data.courseMaps : [{ title: 'Course maps' }], true);
    }
    select('#results').hidden = !enabled('results');
    if (enabled('results')) quickLinks.append(makeLink('Live Results', '#results', 'button red'));
    quickLinks.hidden = !quickLinks.childElementCount;
    status.hidden = true;
    followHash();
    window.addEventListener('hashchange', followHash);
  } catch (error) {
    status.textContent = 'The festival guide could not load. Try reloading the page.';
    console.error(error);
  }
}

init();
