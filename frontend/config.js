/**
 * Runtime API base URL configuration for CareSlot Frontend.
 *
 * - On localhost / 127.0.0.1: uses '' (relative paths) so local start-all.bat + MySQL work as expected.
 * - On Vercel (or other hosted domains): points to the live Render backend.
 */
(function () {
  var host = window.location.hostname;
  var isLocal = host === 'localhost' || host === '127.0.0.1';
  if (!window.CARESLOT_API_BASE) {
    window.CARESLOT_API_BASE = isLocal ? '' : 'https://careslot-deployment.onrender.com';
  }
})();
