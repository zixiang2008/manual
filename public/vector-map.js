/* Pure SVG map renderer. No image, video, canvas, raster tile, or remote map request. */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs = {}, text = '') => {
    const node = document.createElementNS(NS, name);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (text) node.textContent = text;
    return node;
  };
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  class PureVectorMap {
    constructor(container, config, guide) {
      this.container = typeof container === 'string' ? document.getElementById(container) : container;
      this.config = config;
      this.guide = guide || {};
      this.zoom = this.guide?.snap?.overviewZoom || 9.4;
      this.center = { ...config.center };
      this.places = [];
      this.user = null;
      this.radiusKm = 0;
      this.onSelect = null;
      this.pointers = new Map();
      this.build();
      this.bindGestures();
      this.render();
    }

    project(point) {
      const b = this.config.bounds;
      return {
        x: (Number(point.lng) - b.west) / (b.east - b.west) * 1000,
        y: (b.north - Number(point.lat)) / (b.north - b.south) * 1000
      };
    }

    unproject(point) {
      const b = this.config.bounds;
      return {
        lng: b.west + point.x / 1000 * (b.east - b.west),
        lat: b.north - point.y / 1000 * (b.north - b.south)
      };
    }

    build() {
      this.container.replaceChildren();
      this.container.classList.add('pure-vector-map');
      this.container.setAttribute('data-renderer', 'svg-code-only');
      this.svg = el('svg', { viewBox: '0 0 1000 1000', role: 'application', 'aria-label': '清迈纯代码矢量地图', preserveAspectRatio: 'xMidYMid slice' });
      const defs = el('defs');
      const pattern = el('pattern', { id: 'map-grid', width: '80', height: '80', patternUnits: 'userSpaceOnUse' });
      pattern.append(el('path', { d: 'M80 0H0V80', fill: 'none', stroke: 'currentColor', 'stroke-width': '1', opacity: '.08' }));
      defs.append(pattern);
      this.svg.append(defs);
      this.world = el('g', { class: 'vector-world' });
      this.world.append(el('rect', { class: 'vector-paper', x: '0', y: '0', width: '1000', height: '1000' }));
      this.world.append(el('rect', { class: 'vector-grid', x: '0', y: '0', width: '1000', height: '1000', fill: 'url(#map-grid)' }));
      this.drawTerrain();
      this.guideLayer = el('g', { class: 'vector-guide' });
      this.placeLayer = el('g', { class: 'vector-places' });
      this.userLayer = el('g', { class: 'vector-user' });
      this.world.append(this.guideLayer, this.placeLayer, this.userLayer);
      this.svg.append(this.world);
      this.container.append(this.svg);
    }

    drawTerrain() {
      const terrain = el('g', { class: 'vector-terrain', 'aria-hidden': 'true' });
      terrain.append(
        el('path', { class: 'vector-mountain', d: 'M0 0H245Q210 140 270 250T220 500T270 760T190 1000H0Z' }),
        el('path', { class: 'vector-green', d: 'M110 720Q230 640 335 710T520 820Q430 950 210 930Z' }),
        el('path', { class: 'vector-river', d: 'M590 -20C530 100 610 190 570 310S520 500 575 620S610 820 548 1020' })
      );
      const roads = [
        'M300 0Q390 210 485 350T700 1000', 'M90 500Q330 430 510 470T1000 390',
        'M180 800Q400 650 620 680T1000 720', 'M430 0Q500 200 470 400T410 1000',
        'M0 300Q250 350 410 300T1000 250', 'M260 610Q470 540 680 560T1000 520'
      ];
      roads.forEach((d, index) => terrain.append(el('path', { class: index < 2 ? 'vector-road major' : 'vector-road', d })));
      const centre = this.project(this.config.center);
      terrain.append(el('rect', { class: 'vector-old-city', x: centre.x - 42, y: centre.y - 42, width: '84', height: '84', rx: '8' }));
      terrain.append(el('circle', { class: 'vector-radius', cx: centre.x, cy: centre.y, r: '500' }));
      terrain.append(el('circle', { class: 'vector-centre', cx: centre.x, cy: centre.y, r: '7' }));
      this.world.append(terrain);
      this.drawLabels(terrain);
    }

    drawLabels(layer) {
      const labels = [
        ['ดอยสุเทพ · Doi Suthep', 150, 390, 'mountain'], ['Nimman', 425, 465, 'district'],
        ['Old City', 505, 505, 'district'], ['Ping River', 605, 570, 'river'],
        ['Mae Rim', 500, 160, 'district'], ['Hang Dong', 470, 815, 'district']
      ];
      labels.forEach(([name, x, y, kind]) => layer.append(el('text', { class: `vector-label ${kind}`, x, y }, name)));
    }

    bindGestures() {
      this.svg.addEventListener('wheel', event => {
        event.preventDefault();
        this.zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? .55 : -.55);
      }, { passive: false });
      this.svg.addEventListener('pointerdown', event => {
        this.svg.setPointerCapture?.(event.pointerId);
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      });
      this.svg.addEventListener('pointermove', event => {
        const previous = this.pointers.get(event.pointerId);
        if (!previous) return;
        const before = [...this.pointers.values()];
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const after = [...this.pointers.values()];
        if (after.length === 1) this.pan(event.clientX - previous.x, event.clientY - previous.y);
        else if (after.length === 2) {
          const dist = pair => Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y);
          const oldDistance = dist(before), newDistance = dist(after);
          if (oldDistance > 0) this.zoomAt((after[0].x + after[1].x) / 2, (after[0].y + after[1].y) / 2, Math.log2(newDistance / oldDistance));
        }
      });
      const release = event => this.pointers.delete(event.pointerId);
      this.svg.addEventListener('pointerup', release);
      this.svg.addEventListener('pointercancel', release);
    }

    viewport() {
      const scale = 2 ** (this.zoom - 9.4);
      const size = 1000 / scale;
      const p = this.project(this.center);
      return { x: clamp(p.x - size / 2, 0, 1000 - size), y: clamp(p.y - size / 2, 0, 1000 - size), size };
    }

    renderViewport() {
      const v = this.viewport();
      this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.size} ${v.size}`);
      this.container.classList.toggle('is-overview', this.zoom < (this.guide?.snap?.guideMinZoom || 10.8));
    }

    pan(dx, dy) {
      const rect = this.svg.getBoundingClientRect();
      const v = this.viewport();
      const p = this.project(this.center);
      this.center = this.unproject({ x: p.x - dx / rect.width * v.size, y: p.y - dy / rect.height * v.size });
      this.renderViewport();
    }

    zoomAt(clientX, clientY, delta) {
      const rect = this.svg.getBoundingClientRect();
      const before = this.viewport();
      const anchor = { x: before.x + (clientX - rect.left) / rect.width * before.size, y: before.y + (clientY - rect.top) / rect.height * before.size };
      this.zoom = clamp(this.zoom + delta, 9.4, 15);
      const afterSize = this.viewport().size;
      const centre = { x: anchor.x - ((clientX - rect.left) / rect.width - .5) * afterSize, y: anchor.y - ((clientY - rect.top) / rect.height - .5) * afterSize };
      this.center = this.unproject(centre);
      this.render();
    }

    render() { this.renderViewport(); this.renderPlaces(); this.renderUser(); }
    resize() { this.renderViewport(); }
    getZoom() { return this.zoom; }
    fitBounds() { this.center = { ...this.config.center }; this.zoom = 9.4; this.render(); }
    easeTo(options = {}) {
      if (options.center) this.center = { lng: Number(options.center[0]), lat: Number(options.center[1]) };
      if (Number.isFinite(options.zoom)) this.zoom = clamp(options.zoom, 9.4, 15);
      this.render();
    }
    setPlaces(items, onSelect) { this.places = items || []; this.onSelect = onSelect; this.renderPlaces(); }
    setUser(user, radiusKm = 0) { this.user = user; this.radiusKm = radiusKm; this.renderUser(); }

    renderPlaces() {
      if (!this.placeLayer) return;
      this.placeLayer.replaceChildren();
      const overview = this.zoom < 10.8;
      const groups = new Map();
      this.places.forEach(item => {
        const point = this.project(item.location);
        const key = overview ? `${Math.round(point.x / 85)}:${Math.round(point.y / 85)}` : item.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ item, point });
      });
      groups.forEach(rows => {
        const x = rows.reduce((n, row) => n + row.point.x, 0) / rows.length;
        const y = rows.reduce((n, row) => n + row.point.y, 0) / rows.length;
        if (rows.length > 1) {
          const group = el('g', { class: 'vector-cluster', tabindex: '0', role: 'button', 'aria-label': `${rows.length} 个地点`, transform: `translate(${x} ${y})` });
          group.append(el('circle', { r: '22' }), el('text', { y: '5', 'text-anchor': 'middle' }, String(rows.length)));
          const open = () => { this.center = this.unproject({ x, y }); this.zoom = Math.min(12, this.zoom + 1.8); this.render(); };
          group.addEventListener('click', open); group.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(); });
          this.placeLayer.append(group);
        } else {
          const { item, point } = rows[0];
          const group = el('g', { class: `vector-pin${item.id === window.__selectedMapPlace ? ' selected' : ''}`, tabindex: '0', role: 'button', 'aria-label': `${item.category}，${item.name || item.title}`, transform: `translate(${point.x} ${point.y})`, style: `--marker-color:${item.color}` });
          group.append(el('circle', { r: '13' }), el('text', { class: 'vector-pin-icon', y: '5', 'text-anchor': 'middle' }, item.icon || '•'));
          if (!overview) group.append(el('text', { class: 'vector-pin-name', x: '18', y: '5' }, String(item.name || item.title).slice(0, 22)));
          const open = event => { event.stopPropagation(); this.onSelect?.(item.id); };
          group.addEventListener('click', open); group.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
          this.placeLayer.append(group);
        }
      });
    }

    renderUser() {
      if (!this.userLayer) return;
      this.userLayer.replaceChildren();
      if (!this.user) return;
      const point = this.project(this.user);
      if (this.radiusKm) {
        const radius = this.radiusKm / this.config.halfKm * 500;
        this.userLayer.append(el('circle', { class: 'vector-nearby-radius', cx: point.x, cy: point.y, r: radius }));
      }
      this.userLayer.append(el('circle', { class: 'vector-user-halo', cx: point.x, cy: point.y, r: '18' }), el('circle', { class: 'vector-user-dot', cx: point.x, cy: point.y, r: '7' }));
    }
  }

  window.PureVectorMap = PureVectorMap;
})();
