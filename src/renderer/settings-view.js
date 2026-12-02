function mountSettings(section, state, applySettings, showError) {
  const controller = new AbortController();
  section.className = 'settings-workspace';
  section.innerHTML = `
    <aside class="logic-sidebar">
      <div class="logic-sidebar-heading"><h1>Configuración</h1></div>
      <nav class="logic-list" aria-label="Grupos de configuración">
        <button class="logic-list-item settings-group active" type="button" aria-current="page">Apariencia</button>
      </nav>
    </aside>
    <div class="settings-content">
      <h2>Apariencia</h2>
      <label class="settings-color" for="accent-color">Color de acento</label>
      <input id="accent-color" type="color" aria-label="Color de acento" />
    </div>`;
  const input = section.querySelector('#accent-color');
  input.value = state.settings.appearance.accentColor;
  input.disabled = !!state.settingsSaving;
  input.addEventListener('change', async () => {
    state.settingsSaving = true;
    input.disabled = true;
    try {
      const settings = await window.api.setAccentColor(input.value);
      applySettings(settings);
    } catch (error) {
      input.value = state.settings.appearance.accentColor;
      showError(error.message);
    } finally {
      state.settingsSaving = false;
      const currentInput = document.getElementById('accent-color');
      if (currentInput) currentInput.disabled = false;
    }
  }, { signal: controller.signal });
  return () => controller.abort();
}
