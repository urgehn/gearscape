// Renderer entry. For now it only proves the shell works end to end:
// styles load, the page script runs, and the preload bridge answers.
import './styles/app.css';

document.getElementById('content').textContent = 'GearScape';
window.gearscape.ready();
