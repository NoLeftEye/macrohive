(function (root) {
  const commands = ['filtrar', 'logica', 'reporte', 'fd', 'dv'];
  const operators = ['!=', '=', '<=', '>=', '>', '<', '~'];

  function readName(text) {
    const value = text.trim();
    if (!value) throw new Error('Falta un nombre.');
    if (!value.startsWith('"')) return value;
    try {
      const name = JSON.parse(value);
      if (typeof name === 'string' && name) return name;
    } catch (error) {
      throw new Error('El texto entre comillas no es válido.');
    }
    throw new Error('El nombre no es válido.');
  }

  function outside(text, predicate) {
    let quoted = false;
    let escaped = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (quoted && escaped) { escaped = false; continue; }
      if (quoted && char === '\\') { escaped = true; continue; }
      if (char === '"') { quoted = !quoted; continue; }
      if (!quoted && predicate(char, i)) return i;
    }
    return -1;
  }

  function parse(text) {
    const match = text.trim().match(/^\\(\S+)(?:\s+([\s\S]*))?$/);
    if (!match) throw new Error('Escribe una acción que comience con \\, por ejemplo \\fd.');
    const command = match[1].toLowerCase();
    if (!commands.includes(command)) throw new Error(`La acción \\${command} no existe.`);
    const args = (match[2] || '').trim();
    if (command === 'fd') {
      if (args) throw new Error('\\fd no recibe parámetros.');
      return { command };
    }
    if (command !== 'filtrar') return { command, name: readName(args) };

    const index = outside(args, (char) => '<>=!~'.includes(char));
    if (index < 0) throw new Error('Indica una fuente, columna, operador y valor para el filtro.');
    const reference = args.slice(0, index).trim();
    const dot = outside(reference, (char) => char === '.');
    if (dot < 0 || outside(reference.slice(dot + 1), (char) => char === '.') >= 0) {
      throw new Error('Usa fuente.columna; escribe entre comillas los nombres que contienen puntos.');
    }
    const source = readName(reference.slice(0, dot));
    const column = readName(reference.slice(dot + 1));
    const operator = operators.find((item) => args.startsWith(item, index));
    if (!operator || '<>=!~'.includes(args[index + operator.length] || '\0')) {
      throw new Error('El operador del filtro no es válido.');
    }
    const raw = args.slice(index + operator.length).trim();
    if (!raw) throw new Error('Indica el valor del filtro; usa "" para un valor vacío.');
    let value = raw;
    if (raw.startsWith('"')) {
      try {
        value = JSON.parse(raw);
      } catch (error) {
        throw new Error('El valor entre comillas no es válido.');
      }
      if (typeof value !== 'string') throw new Error('El valor del filtro debe ser texto.');
    }
    return { command, source, column, operator, value };
  }

  function reference(name) {
    return /[.\s<>=!~"\\]/.test(name) ? JSON.stringify(name) : name;
  }

  function prefix(text) {
    const value = text.trimStart();
    if (!value.startsWith('"')) return value.toLowerCase();
    try {
      return JSON.parse(value.endsWith('"') ? value : value + '"').toLowerCase();
    } catch (error) {
      return value.slice(1).toLowerCase();
    }
  }

  function suggestions(text, sheets, logics) {
    const match = text.match(/^\\([^\s]*)(?:\s+([\s\S]*))?$/);
    if (!match) return [];
    const command = match[1].toLowerCase();
    if (match[2] === undefined) {
      return commands.filter((item) => item.startsWith(command)).map((item) =>
        ({ label: `\\${item}`, value: `\\${item}${item === 'fd' ? '' : ' '}` }));
    }
    const arg = match[2];
    if (command === 'dv' || command === 'logica' || command === 'reporte') {
      const names = command === 'dv' ? sheets.map((sheet) => sheet.name) : logics.map((logic) => logic.name);
      return names.filter((name) => name.toLowerCase().startsWith(prefix(arg))).slice(0, 8)
        .map((name) => ({ label: name, value: `\\${command} ${name.startsWith('"') || name !== name.trim() ? JSON.stringify(name) : name}` }));
    }
    if (command !== 'filtrar') return [];
    const dot = outside(arg, (char) => char === '.');
    if (dot < 0) {
      return sheets.filter((sheet) => sheet.name.toLowerCase().startsWith(prefix(arg))).slice(0, 8)
        .map((sheet) => ({ label: sheet.name, value: `\\filtrar ${reference(sheet.name)}.` }));
    }
    let source;
    try { source = readName(arg.slice(0, dot)); } catch (error) { return []; }
    const sheet = sheets.find((item) => item.name === source) ||
      sheets.find((item) => item.name.toLowerCase() === source.toLowerCase());
    if (!sheet) return [];
    const column = arg.slice(dot + 1);
    if (outside(column, (char) => '<>=!~'.includes(char)) >= 0) return [];
    return sheet.headers.filter((name) => name.toLowerCase().startsWith(prefix(column))).slice(0, 8)
      .map((name) => ({ label: name, value: `\\filtrar ${reference(sheet.name)}.${reference(name)} ` }));
  }

  function mount(input, box, list, toast, getObjects, execute) {
    let options = [];
    let selected = -1;
    let timer;
    let generation = 0;
    let busy = false;

    function hide() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      selected = -1;
    }
    function render() {
      const objects = getObjects();
      options = suggestions(input.value, objects.sheets, objects.logics);
      selected = -1;
      list.replaceChildren(...options.map((option, index) => {
        const element = document.createElement('div');
        element.id = `action-option-${index}`;
        element.role = 'option';
        element.setAttribute('aria-selected', 'false');
        element.textContent = option.label;
        element.addEventListener('mousedown', (event) => event.preventDefault());
        element.addEventListener('click', () => accept(index));
        return element;
      }));
      list.hidden = !options.length;
      input.setAttribute('aria-expanded', String(options.length > 0));
      input.removeAttribute('aria-activedescendant');
    }
    function accept(index) {
      input.value = options[index].value;
      generation++;
      box.classList.remove('action-error');
      input.removeAttribute('aria-invalid');
      input.focus();
      render();
    }
    function notifyError(message, duration = 5000) {
      clearTimeout(timer);
      toast.textContent = message;
      toast.hidden = false;
      timer = setTimeout(() => { toast.hidden = true; }, duration);
    }
    input.addEventListener('input', () => {
      generation++;
      box.classList.remove('action-error');
      input.removeAttribute('aria-invalid');
      render();
    });
    input.addEventListener('focus', render);
    input.addEventListener('blur', hide);
    input.addEventListener('keydown', async (event) => {
      if (event.key === 'Escape') { hide(); return; }
      if (!list.hidden && options.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        selected = selected < 0 ? (event.key === 'ArrowDown' ? 0 : options.length - 1) :
          (selected + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        [...list.children].forEach((item, index) => item.setAttribute('aria-selected', String(index === selected)));
        input.setAttribute('aria-activedescendant', list.children[selected].id);
        list.children[selected].scrollIntoView({ block: 'nearest' });
        return;
      }
      if (!list.hidden && options.length && event.key === 'Tab') {
        event.preventDefault(); accept(selected < 0 ? 0 : selected); return;
      }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (!list.hidden && selected >= 0) { accept(selected); return; }
      if (busy) {
        box.classList.add('action-error');
        input.setAttribute('aria-invalid', 'true');
        notifyError('Espera a que termine la acción anterior.');
        return;
      }
      const current = generation;
      busy = true;
      input.setAttribute('aria-busy', 'true');
      hide();
      try {
        const action = parse(input.value);
        await execute(action, () => current === generation);
        if (current === generation) {
          input.value = '';
          box.classList.remove('action-error');
          input.removeAttribute('aria-invalid');
          toast.hidden = true;
        }
      } catch (error) {
        if (current === generation) {
          box.classList.add('action-error');
          input.setAttribute('aria-invalid', 'true');
          notifyError(error.message);
        }
      } finally {
        busy = false;
        input.removeAttribute('aria-busy');
      }
    });
  }

  const api = { parse, suggestions, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ActionBar = api;
})(globalThis);
