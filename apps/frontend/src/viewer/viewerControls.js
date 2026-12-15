import './viewerControls.css';

let nextId = 0;
const presetLabels = { iso: 'Šikmý', top: 'Shora', front: 'Zepředu', back: 'Zezadu', right: 'Zprava', left: 'Zleva' };
const directions = [['left', '←', 'doleva'], ['right', '→', 'doprava'], ['up', '↑', 'nahoru'], ['down', '↓', 'dolů']];
const visualLabels = { grid: 'Mřížka', axes: 'Osy', wireframe: 'Drátový model' };

function element(tag, text, attributes = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

export function mountViewerControls(host, canvas, rig, label) {
  const id = `viewer-help-${++nextId}`;
  const panel = element('div', '', { class: 'zp-viewer-controls', role: 'group', 'aria-label': `Ovládání: ${label}` });
  const primary = element('div', '', { class: 'zp-viewer-row' });
  const details = element('details');
  const extra = element('div', '', { class: 'zp-viewer-extra' });
  const help = element('p', 'Myš: tažením otáčejte, pravým tlačítkem posouvejte, kolečkem měňte přiblížení. Dotyk: jeden prst otáčí, dva prsty posouvají a mění přiblížení. Na ploše: šipky otáčejí, Shift + šipky posouvají, +/− přibližuje a oddaluje, F přizpůsobí a R obnoví pohled.', { id });
  const button = (parent, text, run, ariaLabel) => {
    const node = element('button', text, { type: 'button', ...(ariaLabel ? { 'aria-label': ariaLabel } : {}) });
    node.addEventListener('click', run);
    parent.append(node);
    return node;
  };

  const preset = element('select', '', { 'aria-label': 'Přednastavený pohled' });
  preset.append(element('option', 'Vlastní pohled', { value: '', disabled: '' }));
  for (const [value, text] of Object.entries(presetLabels)) preset.append(element('option', text, { value }));
  preset.addEventListener('change', () => rig.preset(preset.value));
  primary.append(preset);
  button(primary, '+', () => rig.command('closer'), 'Přiblížit');
  button(primary, '−', () => rig.command('farther'), 'Oddálit');
  button(primary, 'Přizpůsobit', () => rig.command('fit'), 'Přizpůsobit model ploše');
  button(primary, 'Obnovit', () => rig.command('reset'), 'Obnovit kameru');

  for (const [mode, text, labelPrefix] of [['orbit', 'Otočit', 'Otočit'], ['pan', 'Posunout', 'Posunout']]) {
    const row = element('div', '', { class: 'zp-viewer-row', role: 'group', 'aria-label': text });
    row.append(element('span', text));
    for (const [direction, symbol, directionLabel] of directions) {
      button(row, symbol, () => rig.command(`${mode}-${direction}`), `${labelPrefix} ${directionLabel}`);
    }
    extra.append(row);
  }
  const settings = element('div', '', { class: 'zp-viewer-row' });
  const projection = element('select', '', { 'aria-label': 'Projekce kamery' });
  projection.append(element('option', 'Perspektivní', { value: 'perspective' }), element('option', 'Ortogonální', { value: 'orthographic' }));
  projection.addEventListener('change', () => rig.setProjection(projection.value));
  settings.append(projection);
  const checks = {};
  for (const [key, text] of Object.entries({ rotation: 'Automatické otáčení', ...visualLabels })) {
    if (!(key in rig.state)) continue;
    const wrapper = element('label', '');
    const input = element('input', '', { type: 'checkbox' });
    input.addEventListener('change', () => key === 'rotation' ? rig.setRotation(input.checked) : rig.setVisual(key, input.checked));
    wrapper.append(input, document.createTextNode(text));
    settings.append(wrapper);
    checks[key] = input;
  }
  extra.append(settings, help);
  details.append(element('summary', 'Nastavení a ovládání 3D'), extra);
  panel.append(primary, element('p', 'Jeden prst: otáčení · dva prsty: posun a přiblížení', { class: 'zp-viewer-touch-hint' }), details);
  host.replaceChildren(panel);

  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', label);
  canvas.setAttribute('aria-describedby', id);
  canvas.setAttribute('role', 'region');
  canvas.classList.add('zp-viewer-canvas');
  const update = () => {
    const state = rig.state;
    preset.value = state.view;
    projection.value = state.projection;
    for (const key of Object.keys(checks)) checks[key].checked = state[key];
  };
  const unsubscribe = rig.subscribe(update);
  update();
  return () => { unsubscribe(); panel.remove(); };
}
