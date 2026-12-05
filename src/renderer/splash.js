const params = new URLSearchParams(location.search);
document.getElementById('version').textContent = `Versión ${params.get('version')}`;
for (const name of ['background', 'text', 'accent', 'success']) {
  const color = params.get(name);
  if (/^#[0-9a-f]{6}$/i.test(color)) document.documentElement.style.setProperty(`--splash-${name}`, color);
}
document.getElementById('close').addEventListener('click', () => window.close());

const numbers = document.getElementById('numbers');
for (let i = 0; i < 20; i++) {
  const number = document.createElement('span');
  number.className = 'number';
  const setDigit = () => { number.textContent = Math.floor(Math.random() * 10); };
  setDigit();
  number.style.setProperty('--x', `${Math.random() * 95}%`);
  number.style.setProperty('--y', `${Math.random() * 95}%`);
  number.style.setProperty('--size', `${14 + Math.random() * 14}px`);
  number.style.setProperty('--duration', `${3 + Math.random() * 4}s`);
  number.style.setProperty('--delay', `${-Math.random() * 7}s`);
  number.addEventListener('animationiteration', setDigit);
  numbers.append(number);
}

async function showPhrases() {
  const phrase = document.getElementById('phrase');
  try {
    const text = await window.splashApi.getPhrases();
    const phrases = [...new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
    if (!phrases.length) throw new Error('El archivo de mensajes de espera está vacío.');
    let index = Math.floor(Math.random() * phrases.length);
    phrase.textContent = phrases[index];
    if (phrases.length > 1) {
      setInterval(() => {
        index = (index + 1 + Math.floor(Math.random() * (phrases.length - 1))) % phrases.length;
        phrase.textContent = phrases[index];
      }, 2500);
    }
  } catch (error) {
    console.error('No se pudieron cargar los mensajes de espera:', error);
    phrase.textContent = 'No se pudieron cargar los mensajes de espera.';
  }
}

showPhrases();
