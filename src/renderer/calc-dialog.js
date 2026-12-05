(function (root) {
  const NAME = '(?:"(?:[^"\\\\]|\\\\.)*"|[^\\s.+\\-*/()"]+)';
  const COLUMN_TAIL = new RegExp(`(${NAME})\\.("(?:[^"\\\\]|\\\\.)*|[^\\s.+\\-*/()"]*)$`);
  const SOURCE_TAIL = /(?:^|[\s+\-*/(])("(?:[^"\\]|\\.)*|[^\s.+\-*/()"\d][^\s.+\-*/()"]*)$/;

  function quote(name) {
    return /^[\d.]|[\s.+\-*/()"\\]/.test(name) ? JSON.stringify(name) : name;
  }

  function unquote(text) {
    if (!text.startsWith('"')) return text;
    try {
      return JSON.parse(text.endsWith('"') && text.length > 1 ? text : text + '"');
    } catch (error) {
      return text.slice(1);
    }
  }

  // Sugerencias para el texto anterior al cursor: fuente (solo la actual) o columnas numéricas previas a "limit".
  function suggest(before, sheet, limit = sheet.headers.length) {
    const column = COLUMN_TAIL.exec(before);
    if (column) {
      if (unquote(column[1]).toLowerCase() !== sheet.name.toLowerCase()) return [];
      const prefix = unquote(column[2]).toLowerCase();
      const start = before.length - column[2].length;
      return sheet.headers.map((name, index) => ({ name, index }))
        .filter(({ name, index }) => index < limit && sheet.numeric[index] && name.toLowerCase().startsWith(prefix))
        .slice(0, 8).map(({ name }) => ({ label: name, start, text: quote(name) }));
    }
    const source = SOURCE_TAIL.exec(before);
    if (source && sheet.name.toLowerCase().startsWith(unquote(source[1]).toLowerCase())) {
      return [{ label: sheet.name, start: before.length - source[1].length, text: `${quote(sheet.name)}.` }];
    }
    return [];
  }

  function attachAutocomplete(input, list, getSheet, getLimit) {
    let options = [];
    let selected = -1;
    const hide = () => { list.hidden = true; options = []; selected = -1; input.setAttribute('aria-expanded', 'false'); };
    function accept(index) {
      const option = options[index];
      const caret = input.selectionStart;
      input.value = input.value.slice(0, option.start) + option.text + input.value.slice(caret);
      const position = option.start + option.text.length;
      input.setSelectionRange(position, position);
      input.focus();
      render();
    }
    function render() {
      options = suggest(input.value.slice(0, input.selectionStart), getSheet(), getLimit());
      selected = -1;
      list.replaceChildren(...options.map((option, index) => {
        const item = document.createElement('div');
        item.role = 'option';
        item.textContent = option.label;
        item.addEventListener('mousedown', (event) => event.preventDefault());
        item.addEventListener('click', () => accept(index));
        return item;
      }));
      list.hidden = !options.length;
      input.setAttribute('aria-expanded', String(options.length > 0));
    }
    input.addEventListener('input', render);
    input.addEventListener('click', render);
    input.addEventListener('blur', hide);
    input.addEventListener('keydown', (event) => {
      if (list.hidden || !options.length) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        selected = selected < 0 ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
          : (selected + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        [...list.children].forEach((item, i) => item.setAttribute('aria-selected', String(i === selected)));
      } else if (event.key === 'Tab' || (event.key === 'Enter' && selected >= 0)) {
        event.preventDefault();
        accept(selected < 0 ? 0 : selected);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        hide();
      }
    });
  }

  // Edita (o crea) una columna calculada. onSubmit lanza un Error si falla; el diálogo se mantiene abierto.
  function openEditor(section, sheet, { column = null, onSubmit }) {
    const editing = column !== null;
    const dialog = document.createElement('dialog');
    dialog.className = 'logic-dialog calc-dialog';
    dialog.innerHTML = `
      <form class="logic-dialog-form" novalidate>
        <h2></h2>
        <label class="logic-field">Nombre
          <input type="text" name="name" maxlength="255" autocomplete="off" spellcheck="false">
        </label>
        <label class="logic-field">Fórmula
          <input type="text" name="formula" role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off" spellcheck="false">
        </label>
        <div class="calc-suggestions" role="listbox" aria-label="Columnas numéricas" hidden></div>
        <p class="hint">Usa Fuente.Columna con + - * / y paréntesis, por ejemplo <code></code>. Solo columnas numéricas; las celdas vacías valen 0. Los nombres con espacios o puntos van entre comillas.</p>
        <p class="data-filter-error" role="alert"></p>
        <div class="logic-dialog-actions">
          <button type="button" class="secondary" data-action="cancel">Cancelar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>`;
    const form = dialog.querySelector('form');
    form.querySelector('h2').textContent = editing ? 'Editar columna calculada' : 'Columna calculada';
    const numeric = sheet.headers.filter((_, i) => sheet.numeric[i]);
    form.querySelector('code').textContent = numeric.length > 1
      ? `${quote(sheet.name)}.${quote(numeric[0])} * ${quote(sheet.name)}.${quote(numeric[1])}`
      : `${quote(sheet.name)}.${quote(numeric[0] || 'Columna')} * 2`;
    const error = form.querySelector('[role="alert"]');
    form.elements.name.value = editing ? sheet.headers[column] : '';
    form.elements.name.readOnly = editing;
    form.elements.formula.value = editing ? sheet.calculated[column].formula : '';
    attachAutocomplete(form.elements.formula, form.querySelector('.calc-suggestions'), () => sheet,
      () => editing ? column : sheet.headers.length);
    let busy = false;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      error.textContent = '';
      const name = form.elements.name.value.trim();
      const formula = form.elements.formula.value.trim();
      if (!name) { error.textContent = 'Escribe un nombre para la columna.'; return; }
      if (!formula) { error.textContent = 'Escribe una fórmula.'; return; }
      busy = true;
      try {
        await onSubmit({ name, formula });
        dialog.close();
      } catch (problem) {
        error.textContent = problem.message;
      } finally {
        busy = false;
      }
    });
    form.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    section.append(dialog);
    dialog.showModal();
    (editing ? form.elements.formula : form.elements.name).focus();
  }

  // Modal que bloquea la aplicación mientras se calcula.
  function showBusy(section) {
    const dialog = document.createElement('dialog');
    dialog.className = 'logic-dialog calc-busy';
    dialog.setAttribute('aria-label', 'Calculando');
    dialog.innerHTML = `
      <div class="calc-busy-body" role="status">
        <span class="codicon codicon-loading codicon-modifier-spin" aria-hidden="true"></span>
        <strong>Calculando..</strong>
        <progress hidden max="1" value="0"></progress>
        <span class="hint calc-busy-detail"></span>
      </div>`;
    dialog.addEventListener('cancel', (event) => event.preventDefault());
    section.append(dialog);
    dialog.showModal();
    const bar = dialog.querySelector('progress');
    const detail = dialog.querySelector('.calc-busy-detail');
    return {
      update(progress) {
        if (progress.saving) {
          bar.hidden = true;
          detail.textContent = 'Guardando en el proyecto…';
        } else if (progress.total) {
          bar.hidden = false;
          bar.max = progress.total;
          bar.value = progress.rows;
          detail.textContent = `${progress.rows.toLocaleString()} de ${progress.total.toLocaleString()} filas`;
        }
      },
      close() {
        if (dialog.open) dialog.close();
        dialog.remove();
      },
    };
  }

  const api = { suggest, quote, openEditor, showBusy };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CalcDialog = api;
})(globalThis);
