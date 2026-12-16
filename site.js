const dialog = document.querySelector('#case-dialog');
const certificatesDialog = document.querySelector('#certificates-dialog');
const certificatesButton = document.querySelector('#open-certificates');
const caseFields = ['category', 'title', 'description', 'role'];
let activeTrigger;

// Import once into the active document so gallery images start loading immediately.
const projects = new Map();
const photoSlot = dialog.querySelector('#case-photos');
const detailSlot = dialog.querySelector('#case-details');

function prepareImage(image) {
  if (typeof image.decode === 'function') image.decode().catch(() => {});
}

document.querySelectorAll('template[id]').forEach(template => {
  const fragment = document.importNode(template.content, true);
  const photos = fragment.querySelector('[data-photos]');
  const details = fragment.querySelector('[data-details]');
  const images = Array.from(fragment.querySelectorAll('img'));
  const fields = caseFields.map(field => fragment.querySelector('[data-' + field + ']').textContent);
  projects.set(template.id, {photos, details, images, fields});
  images.forEach(prepareImage);
});
document.querySelectorAll('img').forEach(prepareImage);

document.querySelectorAll('[data-case]').forEach(button => {
  const project = projects.get(button.dataset.case);
  if (!project) return;
  const prioritize = () => {
    for (const image of project.images) {
      if (!image.complete) image.fetchPriority = 'high';
    }
  };
  for (const event of ['pointerenter', 'focus', 'pointerdown']) {
    button.addEventListener(event, prioritize, {once: true});
  }
  button.addEventListener('click', () => {
    const {photos, details, fields} = project;
    caseFields.forEach((field, i) => {
      dialog.querySelector('#case-' + field).textContent = fields[i];
    });
    photoSlot.replaceChildren(...(photos ? [photos] : []));
    photoSlot.hidden = !photos;
    detailSlot.replaceChildren(details);
    activeTrigger = button;
    dialog.classList.toggle('has-gallery', Boolean(dialog.querySelector('.case-gallery')));
    dialog.showModal();
    dialog.scrollTop = 0;
  });
});

certificatesButton.addEventListener('click', () => {
  certificatesDialog.showModal();
  certificatesDialog.scrollTop = 0;
});

[dialog, certificatesDialog].forEach((modal) => {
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
  const mobile = window.matchMedia('(max-width: 660px)');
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
