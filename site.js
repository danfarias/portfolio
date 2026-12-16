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

// Load the PDF renderer only when a certificate is requested.
const viewer = document.querySelector('#pdf-dialog');
const pages = document.querySelector('#pdf-pages');
const statusText = document.querySelector('#pdf-status');
const zoom = document.querySelector('#pdf-zoom');
let currentPdf;

function resetViewer() {
  currentPdf?.task?.destroy().catch(() => {});
  currentPdf = null;
  pages.replaceChildren();
  pages.classList.remove('enlarged');
  zoom.textContent = 'Ampliar';
  zoom.disabled = true;
  statusText.textContent = '';
}

async function showCertificate(link) {
  resetViewer();
  const session = currentPdf = {};
  const title = link.firstChild.textContent.trim();
  viewer.querySelector('h2').textContent = title;
  statusText.textContent = 'Abrindo certificado…';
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
      canvas.style.setProperty('--fit', (78 * base.width / base.height) + 'dvh');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', title + ', página ' + number + ' de ' + pdf.numPages);
      await page.render({canvasContext:canvas.getContext('2d'), viewport}).promise;
      if (currentPdf !== session) return;
      pages.append(canvas);
      zoom.disabled = false;
      statusText.textContent = '';
    }
  } catch {
    if (currentPdf === session) statusText.textContent = 'Não foi possível exibir o certificado. Feche a janela e tente novamente.';
  }
}

document.querySelectorAll('a[aria-controls="pdf-dialog"]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    showCertificate(link);
  });
});
zoom.addEventListener('click', () => {
  zoom.textContent = pages.classList.toggle('enlarged') ? 'Ajustar' : 'Ampliar';
});
viewer.addEventListener('close', resetViewer);
viewer.addEventListener('click', event => {
  if (event.target !== viewer) return;
  const r = viewer.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) viewer.close();
});

// Group links by gallery so navigation stays within the chosen post or event.
const photoDialog = document.querySelector('#photo-dialog');
const stage = document.querySelector('#photo-stage');
const photoZoom = document.querySelector('#photo-zoom');
const photoSelector = 'a[aria-controls="photo-dialog"]';
let photos = [];
let photoIndex = 0;

function setPhotoZoom(enlarged) {
  stage.classList.toggle('enlarged', enlarged);
  photoZoom.textContent = enlarged ? 'Ajustar' : 'Ampliar';
  stage.scrollTo(0, 0);
}

function showPhoto(index) {
  photoIndex = (index + photos.length) % photos.length;
  const link = photos[photoIndex];
  const preview = link.querySelector('img');
  const img = new Image();
  img.alt = link.getAttribute('aria-label') || preview.alt;
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  message.textContent = 'Abrindo imagem…';
  stage.replaceChildren(message);
  setPhotoZoom(false);
  photoZoom.disabled = true;
  photoDialog.querySelector('.photo-controls').hidden = photos.length < 2;
  document.querySelector('#photo-count').textContent = (photoIndex + 1) + ' de ' + photos.length;
  img.onload = () => {
    if (!stage.contains(message)) return;
    img.style.setProperty('--native', img.naturalWidth + 'px');
    stage.replaceChildren(img);
    photoZoom.disabled = false;
  };
  img.onerror = () => {
    if (img.src !== preview.src) img.src = preview.src;
    else message.textContent = 'Não foi possível carregar a imagem.';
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

photoZoom.addEventListener('click', () => setPhotoZoom(!stage.classList.contains('enlarged')));
stage.addEventListener('click', event => {
  if (event.target.tagName === 'IMG') photoZoom.click();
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
  photos = [];
  stage.replaceChildren();
});
