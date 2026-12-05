function mountSettings(section, state, applySettings, showError) {
  const controller = new AbortController();
  const roles = [
    { key: 'background', id: 'background-color', label: 'Fondo', description: 'Área de trabajo y superficies.' },
    { key: 'accent', id: 'accent-color', label: 'Acento principal', description: 'Acciones principales y navegación.' },
    { key: 'secondary', id: 'secondary-color', label: 'Acento secundario', description: 'Acciones secundarias y detalles.' },
    { key: 'success', id: 'success-color', label: 'Confirmación', description: 'Estados y mensajes correctos.' },
  ];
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
      <p class="settings-description">Personaliza los colores de la aplicación. El texto se ajusta automáticamente para mantener el contraste.</p>
      <div class="settings-colors">
        ${roles.map(({ key, id, label, description }) => `
          <div class="settings-color-row">
            <div class="settings-color-info"><label for="${id}">${label}</label><span>${description}</span></div>
            <div class="settings-color-control">
              <span class="settings-preview" data-role="${key}">Aa</span>
              <output for="${id}" data-color-value="${key}"></output>
              <input id="${id}" type="color" data-color-role="${key}" aria-label="${label}" />
            </div>
          </div>`).join('')}
      </div>
    </div>`;
  const sync = () => {
    for (const { key, id } of roles) {
      const input = section.querySelector(`#${id}`);
      if (!input) continue;
      input.value = state.settings.appearance.colors[key].color;
      input.disabled = !!state.settingsSaving;
      section.querySelector(`[data-color-value="${key}"]`).textContent = input.value.toUpperCase();
    }
  };
  sync();
  for (const { key, id } of roles) {
    section.querySelector(`#${id}`).addEventListener('change', async (event) => {
      state.settingsSaving = true;
      const color = event.target.value;
      sync();
      try {
        const settings = await window.api.setAppearanceColor(key, color);
        applySettings(settings);
      } catch (error) {
        showError(error.message);
      } finally {
        state.settingsSaving = false;
        const currentSection = document.getElementById('section');
        if (currentSection.classList.contains('settings-workspace')) {
          for (const role of roles) {
            const input = currentSection.querySelector(`#${role.id}`);
            input.value = state.settings.appearance.colors[role.key].color;
            input.disabled = false;
            currentSection.querySelector(`[data-color-value="${role.key}"]`).textContent = input.value.toUpperCase();
          }
        }
      }
    }, { signal: controller.signal });
  }
  return () => controller.abort();
}
