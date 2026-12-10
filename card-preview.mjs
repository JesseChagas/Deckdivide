export function cardPreviews({ translate }) {
  const preview = document.createElement('aside');
  preview.className = 'card-preview';
  preview.hidden = true;
  preview.id = 'scryfall-card-preview';
  preview.setAttribute('aria-labelledby', 'scryfall-preview-name');
  const title = document.createElement('strong');
  title.id = 'scryfall-preview-name';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'card-preview-close';
  close.textContent = '×';
  close.setAttribute('aria-label', translate('Fechar imagem'));
  const caption = document.createElement('div');
  caption.className = 'card-preview-caption';
  caption.append(title, close);
  const status = document.createElement('p');
  status.className = 'card-preview-status';
  status.setAttribute('role', 'status');
  const picture = document.createElement('div');
  preview.append(caption, status, picture);
  document.body.append(preview);

  let anchor, pinned = false, timer, generation = 0, restoringFocus = false;
  const narrow = matchMedia('(max-width: 600px)');

  function position() {
    if (preview.hidden || !anchor || narrow.matches) return;
    const row = anchor.getBoundingClientRect();
    if (!pinned && (row.bottom < 0 || row.top > innerHeight)) { hide(); return; }
    const width = preview.offsetWidth, height = preview.offsetHeight;
    const side = row.right + width + 12 <= innerWidth;
    const left = side ? row.right + 12 : row.left - width - 12;
    preview.style.left = Math.max(12, Math.min(innerWidth - width - 12, left)) + 'px';
    preview.style.top = Math.max(12, Math.min(innerHeight - height - 12, row.top - 24)) + 'px';
  }

  function hide(returnFocus = false) {
    clearTimeout(timer);
    generation++;
    const previous = anchor;
    if (previous) previous.setAttribute('aria-expanded', 'false');
    anchor = null;
    pinned = false;
    preview.hidden = true;
    picture.replaceChildren();
    if (returnFocus && previous?.isConnected) {
      restoringFocus = true;
      previous.focus({ preventScroll: true });
      restoringFocus = false;
    }
  }

  function imageUrl(card, exactPrinting) {
    const id = exactPrinting && typeof card.imageId === 'string' && /^[a-f0-9]{32}$/i.test(card.imageId)
      ? card.imageId.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : '';
    if (id) return `https://cards.scryfall.io/normal/front/${id[0].toLowerCase()}/${id[1].toLowerCase()}/${id.toLowerCase()}.jpg`;
    const params = new URLSearchParams({ exact: card.name, format: 'image', version: 'normal' });
    if (exactPrinting && typeof card.code === 'string' && /^[a-z0-9]{2,10}$/i.test(card.code)) {
      params.set('set', card.code.toLowerCase());
    }
    return 'https://api.scryfall.com/cards/named?' + params;
  }

  function show(target, card, persist = false) {
    if (anchor === target && !preview.hidden) {
      if (persist) {
        pinned = true;
        preview.classList.add('is-pinned');
        close.hidden = false;
        close.focus({ preventScroll: true });
        position();
      }
      return;
    }
    if (pinned && !persist) return;
    hide();
    anchor = target;
    pinned = persist;
    const current = generation;
    preview.classList.toggle('is-pinned', pinned);
    close.hidden = !pinned;
    title.textContent = card.name;
    status.textContent = translate('Carregando imagem do Scryfall…');
    target.setAttribute('aria-expanded', 'true');
    preview.hidden = false;
    const image = new Image();
    image.alt = card.name;
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    const preferred = imageUrl(card, true), fallback = imageUrl(card, false);
    let triedFallback = preferred === fallback;
    image.onload = () => {
      if (current !== generation) return;
      status.textContent = '';
      picture.replaceChildren(image);
      position();
    };
    image.onerror = () => {
      if (current !== generation) return;
      if (!triedFallback) {
        triedFallback = true;
        image.src = fallback;
        return;
      }
      status.textContent = translate('Imagem indisponível no Scryfall.');
      position();
    };
    image.src = preferred;
    position();
    if (pinned) close.focus({ preventScroll: true });
  }

  close.onclick = () => hide(true);
  document.addEventListener('pointerdown', event => {
    if (anchor && pinned && !preview.contains(event.target) && !anchor.contains(event.target)) hide();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !preview.hidden) { event.preventDefault(); hide(pinned); }
  });
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, { passive: true });

  function attach(button, card, row) {
    button.setAttribute('aria-controls', preview.id);
    button.setAttribute('aria-expanded', 'false');
    row.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || pinned) return;
      clearTimeout(timer);
      timer = setTimeout(() => show(button, card), 300);
    });
    row.addEventListener('pointerleave', () => {
      clearTimeout(timer);
      if (!pinned && anchor === button) hide();
    });
    button.addEventListener('focus', () => {
      if (!restoringFocus && !pinned && button.matches(':focus-visible')) timer = setTimeout(() => show(button, card), 300);
    });
    button.addEventListener('blur', () => {
      clearTimeout(timer);
      if (!pinned && anchor === button) hide();
    });
    button.addEventListener('click', () => {
      if (pinned && anchor === button) hide(true);
      else show(button, card, true);
    });
  }

  return { attach, hide };
}
