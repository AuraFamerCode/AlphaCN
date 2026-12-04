/**
 * AlphaCN architecture diagram.
 *
 * Layout and painting are separate on purpose: layout() is pure, so the
 * geometry can be checked outside a browser, and render() paints it.
 * The page that uses this module is public/architecture.html, served at
 * /architecture.html in development and from the built dist/ in production.
 *
 * The drawing stays quiet on purpose: boxes carry the flow colours and the
 * only arrows drawn join neighbouring bands, so a connector never crosses a
 * box.
 */

const W = 1440;
const MARGIN_LEFT = 44;
const MARGIN_RIGHT = 44;
const FULL = W - MARGIN_LEFT - MARGIN_RIGHT; // 1352
const TOP = 22;
const BOTTOM = 26;
const LANE_GAP = 30;
const PAIR_GAP = 30;
const HEADER = 28;
const LANE_PAD = 14;
const ROW_GAP = 10;
const BOX_GAP = 12;

export const FLOWS = [
  {
    id: 1,
    name: 'Startup',
    detail:
      'server.js loads .env.local, applies pending migrations, initialises the store, then builds Express and attaches the WebSocket server to the same http.Server.',
  },
  {
    id: 2,
    name: 'Accounts & sessions',
    detail:
      'Sign-up and sign-in hash the password with scrypt and return an opaque session token. Only its SHA-256 hash is stored; the browser keeps the raw token in localStorage and sends it as a Bearer token.',
  },
  {
    id: 3,
    name: 'Workspace records',
    detail:
      'Favorites, saved skills, component ideas, and analysis history are read and written per authenticated user through the Prisma repository.',
  },
  {
    id: 4,
    name: 'Skill generation & live updates',
    detail:
      'The Skill Studio creates an analysis job, the server calls OpenAI, and running and final states arrive over the authenticated /ws connection.',
  },
  {
    id: 5,
    name: 'Marketplace & x402',
    detail:
      'Paid skill markdown is released only after a 402 challenge is paid: the authorization is checked, its nonce reserved, and USDC settled to the creator.',
  },
  {
    id: 6,
    name: 'Roles',
    detail: 'buyer, creator, and admin gate the marketplace and admin routes; every account carries one role.',
  },
  {
    id: 0,
    name: 'Shared plumbing',
    detail: 'Every read and write passes through the generated Prisma client into the single SQLite file.',
  },
];

const LANES = [
  {
    id: 'client',
    num: '1',
    title: 'Browser',
    note: 'React 19 · Vite 8 · one bundle',
    rows: [
      [
        {
          id: 'c_app',
          w: 2.2,
          flow: 3,
          title: 'App.jsx',
          meta: ['catalog · search & filters', 'workspace · Skill Studio'],
        },
        {
          id: 'c_market',
          w: 1.6,
          flow: 5,
          title: 'Marketplace.jsx',
          meta: ['listings · purchase detail', 'buyer library · creator studio'],
        },
        { id: 'c_admin', w: 1.1, flow: 6, title: 'AdminDashboard.jsx', meta: ['role-gated overview'] },
        { id: 'c_preview', w: 1.1, title: 'Preview.jsx', meta: ['miniatures · snapshot download'] },
      ],
      [
        { id: 'c_main', w: 0.9, title: 'main.jsx', meta: ['React root · theme'] },
        {
          id: 'c_backend',
          w: 1.5,
          flow: 2,
          title: 'backend.js',
          meta: ['REST + WebSocket client', 'token in localStorage'],
        },
        { id: 'c_catalog', w: 1.1, title: 'catalog-data.json', meta: ['bundled samples'] },
        {
          id: 'c_local',
          w: 1.4,
          title: 'local-data.mjs · local-skill.js',
          meta: ['backup merge · offline draft'],
        },
      ],
    ],
  },
  {
    id: 'wire',
    num: '2',
    title: 'Transport',
    note: 'same origin · no-store on /api',
    rows: [
      [
        { id: 'w_http', w: 1, title: 'HTTPS · JSON API', meta: ['Bearer session token · JSON'] },
        { id: 'w_ws', w: 1, title: 'WebSocket /ws', meta: ['auth-first · 4 KiB · origin checked'] },
      ],
    ],
  },
  {
    id: 'api',
    num: '3',
    title: 'HTTP API',
    note: 'server/app.js · Express 5',
    rows: [
      [
        {
          id: 'a_mw',
          w: 1,
          flow: 0,
          title: 'Middleware',
          meta: ['/api/health · config · static'],
          uses: 'rate limits · 140 kb',
        },
        {
          id: 'a_auth',
          w: 1,
          flow: 2,
          title: 'Auth & account',
          meta: ['/api/auth/* · purchases'],
          uses: 'auth.js',
        },
        {
          id: 'a_work',
          w: 1,
          flow: 3,
          title: 'Workspace',
          meta: ['favorites · skills · ideas'],
          uses: 'validation · serializers',
        },
        {
          id: 'a_market',
          w: 1,
          flow: 5,
          title: 'Marketplace',
          meta: ['/api/marketplace/* · creator'],
          uses: 'x402.js · serializers',
        },
        {
          id: 'a_admin',
          w: 1,
          flow: 6,
          title: 'Admin',
          meta: ['/api/admin/* · roles'],
          uses: 'authorization.js',
        },
        {
          id: 'a_gen',
          w: 1,
          flow: 4,
          title: 'Generate skill',
          meta: ['POST /api/generate-skill'],
          uses: 'generate-skill.js',
        },
      ],
    ],
  },
  {
    id: 'store',
    num: '4',
    title: 'Persistence',
    note: 'reached by every route',
    share: 'left',
    rows: [
      [
        {
          id: 's_store',
          w: 1,
          flow: 0,
          title: 'server/store.js',
          meta: ['Prisma repository · per-user scoping', 'limits · emits analysis.update'],
        },
      ],
      [
        { id: 's_prisma', w: 1, flow: 0, title: 'Prisma Client 6.19', meta: ['generated client'] },
        { id: 's_db', w: 1, flow: 0, title: 'SQLite data/alphacn.db', meta: ['migrate deploy at startup'] },
      ],
    ],
  },
  {
    id: 'outside',
    num: '5',
    title: 'Outside the process',
    note: 'optional · env-switched',
    share: 'right',
    rows: [
      [
        { id: 'x_fac', w: 1, flow: 5, title: 'x402 facilitator', meta: ['/verify + /settle'] },
        { id: 'x_openai', w: 1, flow: 4, title: 'OpenAI API', meta: ['gpt-4o-mini'] },
      ],
      [{ id: 'x_chain', w: 1, flow: 5, title: 'USDC · Base Sepolia', meta: ['eip155:84532 → creator payTo'] }],
    ],
  },
  {
    id: 'boot',
    num: '0',
    title: 'Startup',
    note: 'once, before the first request — builds everything above',
    reference: true,
    rows: [
      [
        { id: 'b0_entry', w: 1, title: 'server.js', meta: ['process entry'] },
        { id: 'b0_env', w: 1, title: 'config.js', meta: ['.env.local'] },
        { id: 'b0_mig', w: 1, title: 'database.js', meta: ['migrate deploy'] },
        { id: 'b0_init', w: 1, title: 'store.initialize()', meta: ['import · seed admin'] },
        { id: 'b0_app', w: 1, title: 'createApp()', meta: ['app.js'] },
        { id: 'b0_http', w: 1, title: 'http.createServer', meta: ['+ attachWebSocket'] },
        { id: 'b0_listen', w: 1, title: 'listen', meta: ['0.0.0.0:$PORT'] },
      ],
    ],
  },
];

const EDGES = [
  // the client's one way out, and the one way back
  { from: 'c_backend', to: 'w_http', flow: 2, tag: true },
  { from: 'w_http', to: 'a_mw', flow: 2, tag: true, label: 'requests' },
  { from: 'w_ws', to: 'c_backend', flow: 4, dashed: true, tag: true },

  // analysis updates are pushed back up the same socket
  { fromLane: 'api', fromSide: 'top', at: 0.75, to: 'w_ws', flow: 4, dashed: true, tag: true, label: 'events' },

  // every route reaches the store directly
  { fromLane: 'api', fromSide: 'bottom', at: 0.3, to: 's_store', flow: 3, tag: true, label: 'store calls' },
  { from: 's_store', to: 's_prisma', flow: 0 },
  { from: 's_prisma', to: 's_db', flow: 0 },

  // the two calls that leave the process
  { from: 'a_gen', to: 'x_openai', flow: 4, tag: true },
  { from: 'a_market', to: 'x_fac', flow: 5, tag: true },
  { from: 'x_fac', to: 'x_chain', flow: 5, dashed: true },

  // the startup sequence, read left to right
  { from: 'b0_entry', to: 'b0_env', flow: 1, thin: true, tag: true },
  { from: 'b0_env', to: 'b0_mig', flow: 1, thin: true },
  { from: 'b0_mig', to: 'b0_init', flow: 1, thin: true },
  { from: 'b0_init', to: 'b0_app', flow: 1, thin: true },
  { from: 'b0_app', to: 'b0_http', flow: 1, thin: true },
  { from: 'b0_http', to: 'b0_listen', flow: 1, thin: true },
];

// ---------------------------------------------------------------- helpers

const round = (value) => Math.round(value * 10) / 10;

const escapeXml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const nodeHeight = (node) => 32 + 13 * (node.meta ? node.meta.length : 0) + (node.uses ? 15 : 0);

function bezierMid(start, controlA, controlB, end) {
  return {
    x: (start[0] + 3 * controlA[0] + 3 * controlB[0] + end[0]) / 8,
    y: (start[1] + 3 * controlA[1] + 3 * controlB[1] + end[1]) / 8,
  };
}

function arrowHead(x, y, angle, size = 7) {
  const leg = size * 0.6;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const backX = x - cos * size;
  const backY = y - sin * size;
  const points = [
    [x, y],
    [backX - sin * leg, backY + cos * leg],
    [backX + sin * leg, backY - cos * leg],
  ];
  return points.map(([px, py]) => `${round(px)},${round(py)}`).join(' ');
}

// ---------------------------------------------------------------- measure

function measure(lane, width) {
  const rows = [];
  let offset = 0;

  for (const row of lane.rows) {
    const weights = row.reduce((sum, node) => sum + (node.w || 1), 0);
    const available = width - BOX_GAP * (row.length - 1);
    let x = 0;
    const boxes = row.map((node) => {
      const boxWidth = available * ((node.w || 1) / weights);
      const box = { node, x, width: boxWidth, height: nodeHeight(node) };
      x += boxWidth + BOX_GAP;
      return box;
    });
    const height = Math.max(...boxes.map((box) => box.height));
    rows.push({ height, y: offset, boxes });
    offset += height + ROW_GAP;
  }

  return { rows, height: HEADER + LANE_PAD * 2 + offset - ROW_GAP };
}

// ---------------------------------------------------------------- layout

export function layout() {
  const nodes = new Map();
  const placed = [];
  let cursorY = TOP;

  for (let index = 0; index < LANES.length; index += 1) {
    const lane = LANES[index];
    const next = LANES[index + 1];

    if (lane.share === 'left' && next && next.share === 'right') {
      const leftWidth = FULL * 0.62 - PAIR_GAP / 2;
      const rightWidth = FULL - leftWidth - PAIR_GAP;
      const left = measure(lane, leftWidth);
      const right = measure(next, rightWidth);
      const height = Math.max(left.height, right.height);
      const pair = [
        { lane, figure: left, x: MARGIN_LEFT, y: cursorY, w: leftWidth, h: height },
        { lane: next, figure: right, x: MARGIN_LEFT + leftWidth + PAIR_GAP, y: cursorY, w: rightWidth, h: height },
      ];
      for (const panel of pair) {
        placeNodes(panel, nodes);
        placed.push(panel);
      }
      cursorY += height + LANE_GAP;
      index += 1;
      continue;
    }

    const figure = measure(lane, FULL);
    const panel = { lane, figure, x: MARGIN_LEFT, y: cursorY, w: FULL, h: figure.height };
    placeNodes(panel, nodes);
    placed.push(panel);
    cursorY += figure.height + LANE_GAP;
  }

  const lanes = placed.map((panel) => ({
    id: panel.lane.id,
    num: panel.lane.num,
    title: panel.lane.title,
    note: panel.lane.note,
    reference: Boolean(panel.lane.reference),
    x: panel.x,
    y: panel.y,
    w: panel.w,
    h: panel.h,
  }));
  const laneById = new Map(placed.map((panel) => [panel.lane.id, panel]));

  // ---- connectors
  const edges = [];
  for (const edge of EDGES) {
    const from = edge.from ? nodes.get(edge.from) : null;
    const to = edge.to ? nodes.get(edge.to) : null;
    const fromPanel = edge.fromLane ? laneById.get(edge.fromLane) : null;
    const toPanel = edge.toLane ? laneById.get(edge.toLane) : null;
    if ((edge.from && !from) || (edge.to && !to) || (edge.fromLane && !fromPanel)) continue;

    const start = from
      ? { x: from.x + from.w / 2, y: from.y + from.h }
      : {
          x: fromPanel.x + fromPanel.w * (edge.at ?? 0.5),
          y: edge.fromSide === 'top' ? fromPanel.y : fromPanel.y + fromPanel.h,
        };
    const end = to
      ? { x: to.x + to.w / 2, y: to.y }
      : { x: toPanel.x + toPanel.w * (edge.at ?? 0.5), y: toPanel.y + 4 };

    if (from && to && Math.abs(from.y + from.h / 2 - (to.y + to.h / 2)) < 10) {
      const goingRight = to.x > from.x;
      const startX = goingRight ? from.x + from.w : from.x;
      const endX = goingRight ? to.x : to.x + to.w;
      const y = from.y + from.h / 2;
      const step = Math.abs(endX - startX) * 0.45;
      edges.push({
        ...edge,
        d: `M ${round(startX)} ${round(y)} C ${round(startX + Math.sign(endX - startX) * step)} ${round(
          y,
        )} ${round(endX - Math.sign(endX - startX) * step)} ${round(y)} ${round(endX)} ${round(y)}`,
        tip: { x: endX, y, angle: goingRight ? 0 : Math.PI },
        badge: { x: (startX + endX) / 2, y },
      });
      continue;
    }

    const up = end.y < start.y;
    const begin = up && from ? { x: from.x + from.w / 2, y: from.y } : start;
    const finish = to ? { x: to.x + to.w / 2, y: to.y } : end;
    const dy = finish.y - begin.y;
    const reach = Math.max(Math.abs(dy) * 0.45, 22) * Math.sign(dy || 1);
    const c1 = [begin.x, begin.y + reach];
    const c2 = [finish.x, finish.y - reach];

    edges.push({
      ...edge,
      d: `M ${round(begin.x)} ${round(begin.y)} C ${round(c1[0])} ${round(c1[1])} ${round(c2[0])} ${round(
        c2[1],
      )} ${round(finish.x)} ${round(finish.y)}`,
      tip: { x: finish.x, y: finish.y, angle: up ? -Math.PI / 2 : Math.PI / 2 },
      badge: bezierMid([begin.x, begin.y], c1, c2, [finish.x, finish.y]),
    });
  }

  const bottom = placed.reduce((lowest, panel) => Math.max(lowest, panel.y + panel.h), TOP);

  return {
    width: W,
    height: bottom + BOTTOM,
    lanes,
    nodes,
    nodeList: [...nodes.values()],
    edges,
  };
}

// -- inner: lay a band's rows out, centred in the panel
function placeNodes(panel, registry) {
  const rowsHeight =
    panel.figure.rows.reduce((sum, row) => sum + row.height, 0) +
    ROW_GAP * (panel.figure.rows.length - 1);
  const spare = panel.h - HEADER - LANE_PAD * 2 - rowsHeight;
  let rowY = panel.y + HEADER + LANE_PAD + Math.max(0, spare) / 2;

  for (const row of panel.figure.rows) {
    for (const box of row.boxes) {
      const node = box.node;
      registry.set(node.id, {
        id: node.id,
        title: node.title,
        meta: node.meta || [],
        uses: node.uses || '',
        flow: node.flow,
        reference: Boolean(panel.lane.reference),
        x: panel.x + box.x,
        y: rowY + (row.height - box.height) / 2,
        w: box.width,
        h: box.height,
        lane: panel.lane.id,
      });
    }
    rowY += row.height + ROW_GAP;
  }
}

// ---------------------------------------------------------------- render

function nodeMarkup(node) {
  const accent = node.flow !== undefined;
  const padX = 12 + (accent ? 5 : 0);
  const titleY = node.y + 18;
  const metaStart = node.y + 32.5;
  const step = 13.5;

  const meta = node.meta
    .map(
      (line, index) =>
        `<text class="node-meta" x="${round(node.x + padX)}" y="${round(
          metaStart + index * step,
        )}">${escapeXml(line)}</text>`,
    )
    .join('');
  const uses = node.uses
    ? `<text class="node-uses f${node.flow}" x="${round(node.x + padX)}" y="${round(
        metaStart + node.meta.length * step + 2,
      )}">${escapeXml(node.uses)}</text>`
    : '';
  const bar = accent
    ? `<rect class="node-bar f${node.flow}" x="${round(node.x + 3)}" y="${round(
        node.y + 6,
      )}" width="3" height="${round(node.h - 12)}" rx="1.5"/>`
    : '';

  return `<g class="node">
  <title>${escapeXml(node.title)}${node.meta.length ? ' — ' + escapeXml(node.meta.join(' · ')) : ''}${
    node.uses ? ` · uses ${escapeXml(node.uses)}` : ''
  }</title>
  <rect class="node-plate" x="${round(node.x)}" y="${round(node.y)}" width="${round(
    node.w,
  )}" height="${round(node.h)}" rx="4"/>
  ${bar}
  <text class="node-title" x="${round(node.x + padX)}" y="${round(titleY)}">${escapeXml(
    node.title,
  )}</text>
  ${meta}
  ${uses}
</g>`;
}

function laneMarkup(lane) {
  const noteFits = lane.note && lane.note.length * 5.2 + lane.title.length * 7 + 80 < lane.w;
  const note = noteFits
    ? `<text class="lane-note" x="${round(lane.x + lane.w - 14)}" y="${round(
        lane.y + 18,
      )}" text-anchor="end">${escapeXml(lane.note)}</text>`
    : '';

  return `<g class="lane${lane.reference ? ' is-reference' : ''}">
  <rect x="${round(lane.x)}" y="${round(lane.y)}" width="${round(lane.w)}" height="${round(
    lane.h,
  )}" rx="6"/>
  <text class="lane-title" x="${round(lane.x + 14)}" y="${round(lane.y + 18)}">${
    lane.num ? `<tspan class="lane-num">${escapeXml(lane.num)}</tspan> ` : ''
  }${escapeXml(lane.title.toUpperCase())}</text>
  ${note}
</g>`;
}

function edgeMarkup(edge) {
  const classes = ['edge', `f${edge.flow}`];
  if (edge.dashed) classes.push('dash');
  if (edge.thin) classes.push('thin');
  const flow = FLOWS.find((item) => item.id === edge.flow);

  const badge = edge.tag
    ? `<circle class="badge" cx="${round(edge.badge.x)}" cy="${round(edge.badge.y)}" r="7.5"/>
  <text class="badge-text" x="${round(edge.badge.x)}" y="${round(
      edge.badge.y + 3.2,
    )}" text-anchor="middle">${edge.flow}</text>`
    : '';
  const label = edge.label
    ? `<text class="edge-label" x="${round(edge.badge.x + 13)}" y="${round(
        edge.badge.y + 3.2,
      )}">${escapeXml(edge.label)}</text>`
    : '';

  return `<g class="${classes.join(' ')}">
  <title>${edge.flow} · ${escapeXml(flow ? flow.name : '')}${edge.dashed ? ' — event or response' : ''}</title>
  <path d="${edge.d}"/>
  <polygon points="${arrowHead(edge.tip.x, edge.tip.y, edge.tip.angle)}"/>
  ${badge}
  ${label}
</g>`;
}

export function render(container) {
  const model = layout();
  container.innerHTML = `<svg class="diagram" viewBox="0 0 ${model.width} ${model.height}" role="img" aria-label="AlphaCN architecture: browser, transport, HTTP API, persistence, external services and the startup sequence.">
  <g class="lane-layer">${model.lanes.map(laneMarkup).join('\n')}</g>
  <g class="edge-layer">${model.edges.map(edgeMarkup).join('\n')}</g>
  <g class="node-layer">${model.nodeList.map(nodeMarkup).join('\n')}</g>
</svg>`;
  return model;
}
