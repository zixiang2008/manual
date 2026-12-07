const googlePhotoHost = /^lh[1-6]\.(?:googleusercontent\.com|ggpht\.com)$/i;
const googleViewerHost = /^(?:www\.|images\.)?google\.com$/i;

export function googlePhotoSource(value) {
  try {
    let url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    if (googleViewerHost.test(url.hostname) && url.pathname === '/imgres') {
      url = new URL(url.searchParams.get('imgurl'));
    } else if ((googleViewerHost.test(url.hostname) || url.hostname === 'maps.google.com') &&
        url.pathname.startsWith('/maps/place/')) {
      const payload = decodeURIComponent(url.pathname.split('/data=')[1] || '');
      const embedded = payload.match(/!6s(https:\/\/[^!]+)(?=!7i\d+!8i\d+|!)/)?.[1];
      if (embedded) url = new URL(embedded);
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !googlePhotoHost.test(url.hostname)) return '';
    // Maps can copy a webp-only thumbnail URL. Ask the same image host for a
    // display-sized rendition without the webp or crop flags.
    if (!/^\/(?:geougc|grass-cs|p|a-|gps-cs-s)\/[\w-]+(?:=[\w-]+)?$/.test(url.pathname)) return '';
    url.pathname = url.pathname.replace(/=[\w-]+$/, '') + '=w1200-h900-no';
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

export function isGoogleMapsPage(value) {
  try {
    const url = new URL(value);
    return ['maps.app.goo.gl', 'maps.google.com'].includes(url.hostname) ||
      googleViewerHost.test(url.hostname) && /^\/(?:maps|imgres)(?:\/|$)/.test(url.pathname) ||
      url.hostname === 'goo.gl' && url.pathname.startsWith('/maps/');
  } catch {
    return false;
  }
}
