const dialog = document.querySelector('#case-dialog');
const certificatesDialog = document.querySelector('#certificates-dialog');
const certificatesButton = document.querySelector('#open-certificates');
const caseFields = ['category', 'title', 'description', 'role'];
let activeTrigger;

// Read the inert templates in button order, including the collapsed projects last.
const triggers = [...document.querySelectorAll('[data-case]')];
const queues = new Map();
const retainedImages = [];
const scheduled = new Set();
const decoded = new Set();
const pending = [];
let running = 0;

for (const button of triggers) {
  const template = document.getElementById(button.dataset.case);
  const urls = [...template.content.querySelectorAll('img[src]')]
    .map(img => new URL(img.getAttribute('src'), document.baseURI).href);
  queues.set(button, {urls: [...new Set(urls)], urgent: false});
}

function limitedConnection() {
  const connection = navigator.connection;
  return connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType);
}

function pump() {
  while (running < 3 && pending.length) {
    const group = pending[0];
    if (!group.urgent && limitedConnection()) return;
    const url = group.urls.shift();
    if (!group.urls.length) pending.shift();
    if (!url || scheduled.has(url)) continue;
    scheduled.add(url);
    running++;
    const img = new Image();
    retainedImages.push(img);
    img.fetchPriority = group.urgent ? 'high' : 'low';
    img.src = url;
    img.decode().then(() => decoded.add(url)).catch(() => {}).finally(() => {
      running--;
      pump();
    });
  }
}

function prioritize(button) {
  const group = queues.get(button);
  if (!group.urls.length) return;
  group.urgent = true;
  const index = pending.indexOf(group);
  if (index >= 0) pending.splice(index, 1);
  pending.unshift(group);
  pump();
}

window.addEventListener('load', () => {
  if (limitedConnection()) return;
  const start = () => {
    for (const group of queues.values()) {
      if (group.urls.length && !group.urgent) pending.push(group);
    }
    pump();
  };
  if (window.requestIdleCallback) window.requestIdleCallback(start);
  else setTimeout(start, 1500);
}, {once:true});

function reserveImages(modal) {
  for (const img of modal.querySelectorAll('img')) {
    if (decoded.has(img.src) || img.complete || img.classList.contains('loading')) continue;
    img.classList.add('loading');
    const reveal = () => img.classList.remove('loading');
    img.addEventListener('load', reveal, {once:true});
    img.addEventListener('error', reveal, {once:true});
  }
}


const projects = new Map();
const photoSlot = dialog.querySelector('#case-photos');
const detailSlot = dialog.querySelector('#case-details');

function getProject(id) {
  if (!projects.has(id)) {
    const template = document.getElementById(id);
    if (!template?.content) return;
    const fragment = document.importNode(template.content, true);
    projects.set(id, {
      photos: fragment.querySelector('[data-photos]'),
      details: fragment.querySelector('[data-details]'),
      fields: caseFields.map(field => fragment.querySelector('[data-' + field + ']').textContent)
    });
  }
  return projects.get(id);
}

triggers.forEach(button => {
  for (const event of ['pointerenter', 'focusin', 'touchstart']) {
    button.addEventListener(event, () => prioritize(button), {passive:true});
  }
  button.addEventListener('click', () => {
    prioritize(button);
    const project = getProject(button.dataset.case);
    if (!project) return;
    const {photos, details, fields} = project;
    caseFields.forEach((field, i) => {
      dialog.querySelector('#case-' + field).textContent = fields[i];
    });
    photoSlot.replaceChildren(...(photos ? [photos] : []));
    photoSlot.hidden = !photos;
    detailSlot.replaceChildren(details);
    activeTrigger = button;
    dialog.classList.toggle('has-gallery', Boolean(dialog.querySelector('.case-gallery')));
    reserveImages(dialog);
    dialog.showModal();
    dialog.scrollTop = 0;
  });
});

certificatesButton.addEventListener('click', () => {
  reserveImages(certificatesDialog);
  certificatesDialog.showModal();
  certificatesDialog.scrollTop = 0;
});

[dialog, certificatesDialog, document.querySelector('#photo-dialog')].forEach((modal) => {
  modal.addEventListener('click', (event) => {
    if (event.target !== modal) return;

    const bounds = modal.getBoundingClientRect();
    const outside = event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom;

    if (outside) modal.close();
  });
});

certificatesDialog.addEventListener('close', () => certificatesButton.focus());
dialog.addEventListener('close', () => activeTrigger?.focus());

const menuButton = document.querySelector('.menu-toggle');
if (menuButton) {
  const header = menuButton.closest('header');
  const mobile = window.matchMedia('(max-width: 1050px)');
  const setMenu = open => menuButton.setAttribute('aria-expanded', String(open));
  function syncMenu() {
    menuButton.hidden = !mobile.matches;
    setMenu(false);
  }
  syncMenu();
  mobile.addEventListener('change', syncMenu);
  menuButton.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
  header.addEventListener('click', event => {
    if (event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('click', event => {
    if (!header.contains(event.target)) setMenu(false);
  });
  header.addEventListener('focusout', event => {
    if (event.relatedTarget && !header.contains(event.relatedTarget)) setMenu(false);
  });
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      setMenu(false);
      menuButton.focus();
    }
  });
}

// Keep the point under the cursor or between the fingers fixed while scaling.
function attachZoom(area) {
  const toolbar = area.closest('dialog').querySelector('.zoom-tools');
  const [minus, reset, plus] = toolbar.querySelectorAll('button');
  const pointers = new Map();
  let scale = 1;
  let safariScale = 1;
  let lastTap;
  let tap;
  const media = () => [...area.querySelectorAll('canvas,img')];

  function update() {
    const items = media();
    reset.textContent = Math.round(scale * 100) + '%';
    minus.disabled = !items.length || scale <= 1;
    plus.disabled = !items.length || scale >= 6;
    reset.disabled = !items.length;
    area.classList.toggle('enlarged', scale > 1);
    const css = getComputedStyle(area);
    const width = area.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    const height = area.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    for (const item of items) {
      const h = item.naturalHeight || item.height;
      const w = item.matches('img[src$="/formulario.webp"]') ? h : (item.naturalWidth || item.width);
      item.style.width = Math.min(width, height * w / h, w) * scale + 'px';
    }
  }

  function change(value, point, previous = point) {
    const items = media();
    if (!items.length) return;
    const bounds = area.getBoundingClientRect();
    const middle = {x:bounds.left + bounds.width / 2, y:bounds.top + bounds.height / 2};
    const from = previous || middle;
    const to = point || middle;
    const item = items.find(el => el.getBoundingClientRect().bottom >= from.y) || items.at(-1);
    const rect = item.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(1, (from.x - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (from.y - rect.top) / rect.height));
    scale = Math.max(1, Math.min(6, value));
    update();
    const next = item.getBoundingClientRect();
    area.scrollBy(next.left + x * next.width - to.x, next.top + y * next.height - to.y);
  }
  function clear() {
    pointers.clear();
    tap = lastTap = null;
    scale = 1;
    update();
    area.scrollTo(0,0);
  }
  minus.onclick = () => change(scale / 1.25);
  plus.onclick = () => change(scale * 1.25);
  reset.onclick = clear;

  const modal = area.closest('dialog');
  window.addEventListener('keydown', event => {
    if (!modal.open || event.altKey || event.isComposing || !(event.metaKey || event.ctrlKey)) return;
    const increase = event.key === '+' || event.key === '=' || event.code === 'NumpadAdd';
    const decrease = event.key === '-' || event.key === '−' || event.code === 'NumpadSubtract';
    if (!increase && !decrease) return;
    event.preventDefault();
    (increase ? plus : minus).click();
  }, {capture:true});

  area.addEventListener('wheel', event => {
    // Trackpad pinches arrive as Ctrl+wheel. Leave ordinary scrolling to the browser.
    if (!event.ctrlKey || !media().length) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    change(scale * Math.exp(-Math.max(-.45, Math.min(.45, delta * .01))), event);
  }, {passive:false});

  // Safari sends gesture events for trackpad pinches.
  area.addEventListener('gesturestart', e => { e.preventDefault(); safariScale = scale; });
  area.addEventListener('gesturechange', e => {
    e.preventDefault();
    if (pointers.size < 2) change(safariScale * e.scale, {x:e.clientX, y:e.clientY});
  });

  function pinch() {
    const [a,b] = pointers.values();
    return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  area.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !media().length) return;
    area.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    tap = pointers.size === 1 ? e : null;
    if (!tap) lastTap = null;
  });
  area.addEventListener('pointermove', e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const before = pointers.size === 2 && pinch();
    pointers.set(e.pointerId, e);
    if (tap && Math.hypot(tap.x-e.x,tap.y-e.y)>5) tap = null;
    if (before && before.distance) {
      const after = pinch();
      change(scale * after.distance / before.distance, after, before);
    } else if (pointers.size === 1) {
      area.scrollBy(old.x-e.x, old.y-e.y);
    }
  });
  area.addEventListener('pointerup', e => {
    pointers.delete(e.pointerId);
    if (tap && e.timeStamp-tap.timeStamp < 350) {
      if (lastTap && e.timeStamp-lastTap.timeStamp < 330 && Math.hypot(lastTap.x-e.x,lastTap.y-e.y)<28) {
        if (scale > 1) clear();
        else change(2.5,e);
        lastTap = null;
      } else lastTap = e;
    }
    tap = null;
  });
  area.addEventListener('lostpointercapture', e => pointers.delete(e.pointerId));
  new ResizeObserver(update).observe(area);
  return {clear, update};
}

// Load the PDF renderer only when a PDF is requested.
const viewer = document.querySelector('#pdf-dialog');
const pages = document.querySelector('#pdf-pages');
const statusText = document.querySelector('#pdf-status');
const pdfZoom = attachZoom(pages);
let currentPdf;

function viewerText(pt, en) {
  return document.documentElement.lang === 'en' ? en : pt;
}

function resetViewer() {
  currentPdf?.task?.destroy().catch(() => {});
  currentPdf = null;
  pages.replaceChildren();
  pdfZoom.clear();
  statusText.textContent = '';
}

async function showPdf(link) {
  resetViewer();
  const session = currentPdf = {};
  const title = link.classList.contains('study-report')
    ? viewerText('Relatório de delivery', 'Food delivery report')
    : link.firstChild.textContent.trim();
  viewer.querySelector('h2').textContent = title;
  statusText.textContent = viewerText('Abrindo PDF…', 'Opening PDF…');
  viewer.showModal();
  try {
    const pdfjs = await import('./assets/pdfjs/pdf.min.mjs');
    if (currentPdf !== session) return;
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
    session.task = pdfjs.getDocument({url: link.href, isEvalSupported: false});
    const pdf = await session.task.promise;
    for (let number = 1; number <= pdf.numPages; number++) {
      if (currentPdf !== session) return;
      const page = await pdf.getPage(number);
      if (currentPdf !== session) return;
      const base = page.getViewport({scale:1});
      const viewport = page.getViewport({scale:2200 / Math.max(base.width, base.height)});
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', title + viewerText(', página ', ', page ') + number + viewerText(' de ', ' of ') + pdf.numPages);
      await page.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
      if (currentPdf !== session) return;
      pages.append(canvas);
      statusText.textContent = '';
      pdfZoom.update();
    }
  } catch {
    if (currentPdf === session) statusText.textContent = viewerText('Não foi possível exibir o PDF. Feche a janela e tente novamente.', 'Couldn’t display the PDF. Close this window and try again.');
  }
}

// Project links are added when a case opens.
document.addEventListener('click', event => {
  const link = event.target.closest('a[aria-controls="pdf-dialog"], a[href$=".pdf" i]');
  if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  showPdf(link);
});
viewer.addEventListener('close', () => { if (!viewer.open) resetViewer(); });
viewer.addEventListener('click', event => {
  if (event.target !== viewer) return;
  const r = viewer.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) viewer.close();
});

// Group links by gallery so navigation stays within the chosen post or event.
const photoDialog = document.querySelector('#photo-dialog');
const stage = document.querySelector('#photo-stage');
const photoZoom = attachZoom(stage);
const photoSelector = 'a[aria-controls="photo-dialog"]';
let photos = [];
let photoIndex = 0;


function showPhoto(index) {
  photoIndex = (index + photos.length) % photos.length;
  const link = photos[photoIndex];
  const preview = link.querySelector('img');
  const img = new Image();
  img.alt = link.getAttribute('aria-label') || preview.alt;
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  message.textContent = viewerText('Abrindo imagem…', 'Loading image…');
  stage.replaceChildren(message);
  photoZoom.clear();
  photoDialog.querySelector('.photo-controls').hidden = photos.length < 2;
  document.querySelector('#photo-count').textContent = (photoIndex + 1) + viewerText(' de ', ' of ') + photos.length;
  img.onload = () => {
    if (!stage.contains(message)) return;
    img.draggable = false;
    stage.replaceChildren(img);
    photoZoom.update();
  };
  img.onerror = () => {
    if (img.src !== preview.src) img.src = preview.src;
    else message.textContent = viewerText('Não foi possível carregar a imagem.', 'Couldn’t load this image.');
  };
  img.src = link.href;
}

document.addEventListener('click', event => {
  const link = event.target.closest(photoSelector);
  if (!link) return;
  event.preventDefault();
  const group = link.closest('.gallery-grid, .extra-project-photos');
  photos = [...group.querySelectorAll(photoSelector)];
  document.querySelector('#photo-title').textContent =
    link.closest('article')?.querySelector('h3')?.textContent ||
    document.querySelector('#case-title').textContent;
  photoDialog.showModal();
  showPhoto(photos.indexOf(link));
});

document.querySelector('#photo-prev').addEventListener('click', () => showPhoto(photoIndex - 1));
document.querySelector('#photo-next').addEventListener('click', () => showPhoto(photoIndex + 1));
photoDialog.addEventListener('keydown', event => {
  if (photos.length < 2 || stage.classList.contains('enlarged')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showPhoto(photoIndex + (event.key === 'ArrowRight' ? 1 : -1));
  }
});
photoDialog.addEventListener('close', () => {
  if (photoDialog.open) return;
  photos = [];
  stage.replaceChildren();
});
