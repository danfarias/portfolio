const dialog = document.querySelector('#case-dialog');
const certificatesDialog = document.querySelector('#certificates-dialog');
const certificatesButton = document.querySelector('#open-certificates');
const caseFields = ['category', 'title', 'description', 'role'];
let activeTrigger;

document.querySelectorAll('[data-case]').forEach((button) => {
  button.addEventListener('click', () => {
    const project = document.getElementById(button.dataset.case).content;

    caseFields.forEach((field) => {
      dialog.querySelector('#case-' + field).textContent =
        project.querySelector('[data-' + field + ']').textContent;
    });

    const photos = project.querySelector('[data-photos]');
    const photoSlot = dialog.querySelector('#case-photos');
    photoSlot.replaceChildren(...(photos ? [photos.cloneNode(true)] : []));
    photoSlot.hidden = !photos;

    dialog.querySelector('#case-details').replaceChildren(
      project.querySelector('[data-details]').cloneNode(true)
    );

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
