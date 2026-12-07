'use strict';
/* =====================================================================
   ORBWEAVE Enterprise layer (ArchiMate 3.2 + TOGAF tags)
   Pure logic, no DOM and no Orbweave globals, so it runs in the app and in Node tests.
   Works on the plain model object (the same shape that is saved in the .orbweave file):
     { types:[{id,name,..., ea?:{el}}], relations:[{id,name,..., ea?:{rel,rev}}], entries:[...], ea?:{...} }
   ===================================================================== */
(function (g) {
  const TABLE = (typeof module === 'object' && module.exports && typeof require === 'function') ? require('./ea-table.js') : g.EA_TABLE;

  /* ---------------- layers ---------------- */
  const LAYERS = [
    { id: 'strategy', name: 'Strategy', color: '#ff8a5c' },
    { id: 'business', name: 'Business', color: '#ffd166' },
    { id: 'application', name: 'Application', color: '#4cc9f0' },
    { id: 'technology', name: 'Technology', color: '#9ad06b' },
    { id: 'physical', name: 'Physical', color: '#7be0c3' },
    { id: 'motivation', name: 'Motivation', color: '#b79cff' },
    { id: 'implementation', name: 'Implementation & Migration', color: '#f4a6e0' },
    { id: 'other', name: 'Other', color: '#a8b3cf' }
  ];
  const LAYER = Object.fromEntries(LAYERS.map(l => [l.id, l]));

  /* ---------------- element types (ArchiMate 3.2 names, as used in the exchange format) ---------------- */
  // [key, label, layer, aspect]   aspect: active | behavior | passive | composite | strategy | motivation | impl | other
  const EL_LIST = [
    ['Resource', 'Resource', 'strategy', 'strategy'], ['Capability', 'Capability', 'strategy', 'strategy'],
    ['ValueStream', 'Value Stream', 'strategy', 'strategy'], ['CourseOfAction', 'Course of Action', 'strategy', 'strategy'],
    ['BusinessActor', 'Business Actor', 'business', 'active'], ['BusinessRole', 'Business Role', 'business', 'active'],
    ['BusinessCollaboration', 'Business Collaboration', 'business', 'active'], ['BusinessInterface', 'Business Interface', 'business', 'active'],
    ['BusinessProcess', 'Business Process', 'business', 'behavior'], ['BusinessFunction', 'Business Function', 'business', 'behavior'],
    ['BusinessInteraction', 'Business Interaction', 'business', 'behavior'], ['BusinessEvent', 'Business Event', 'business', 'behavior'],
    ['BusinessService', 'Business Service', 'business', 'behavior'], ['BusinessObject', 'Business Object', 'business', 'passive'],
    ['Contract', 'Contract', 'business', 'passive'], ['Representation', 'Representation', 'business', 'passive'], ['Product', 'Product', 'business', 'composite'],
    ['ApplicationComponent', 'Application Component', 'application', 'active'], ['ApplicationCollaboration', 'Application Collaboration', 'application', 'active'],
    ['ApplicationInterface', 'Application Interface', 'application', 'active'], ['ApplicationFunction', 'Application Function', 'application', 'behavior'],
    ['ApplicationInteraction', 'Application Interaction', 'application', 'behavior'], ['ApplicationProcess', 'Application Process', 'application', 'behavior'],
    ['ApplicationEvent', 'Application Event', 'application', 'behavior'], ['ApplicationService', 'Application Service', 'application', 'behavior'],
    ['DataObject', 'Data Object', 'application', 'passive'],
    ['Node', 'Node', 'technology', 'active'], ['Device', 'Device', 'technology', 'active'], ['SystemSoftware', 'System Software', 'technology', 'active'],
    ['TechnologyCollaboration', 'Technology Collaboration', 'technology', 'active'], ['TechnologyInterface', 'Technology Interface', 'technology', 'active'],
    ['Path', 'Path', 'technology', 'active'], ['CommunicationNetwork', 'Communication Network', 'technology', 'active'],
    ['TechnologyFunction', 'Technology Function', 'technology', 'behavior'], ['TechnologyProcess', 'Technology Process', 'technology', 'behavior'],
    ['TechnologyInteraction', 'Technology Interaction', 'technology', 'behavior'], ['TechnologyEvent', 'Technology Event', 'technology', 'behavior'],
    ['TechnologyService', 'Technology Service', 'technology', 'behavior'], ['Artifact', 'Artifact', 'technology', 'passive'],
    ['Equipment', 'Equipment', 'physical', 'active'], ['Facility', 'Facility', 'physical', 'active'],
    ['DistributionNetwork', 'Distribution Network', 'physical', 'active'], ['Material', 'Material', 'physical', 'passive'],
    ['Stakeholder', 'Stakeholder', 'motivation', 'motivation'], ['Driver', 'Driver', 'motivation', 'motivation'], ['Assessment', 'Assessment', 'motivation', 'motivation'],
    ['Goal', 'Goal', 'motivation', 'motivation'], ['Outcome', 'Outcome', 'motivation', 'motivation'], ['Principle', 'Principle', 'motivation', 'motivation'],
    ['Requirement', 'Requirement', 'motivation', 'motivation'], ['Constraint', 'Constraint', 'motivation', 'motivation'],
    ['Meaning', 'Meaning', 'motivation', 'motivation'], ['Value', 'Value', 'motivation', 'motivation'],
    ['WorkPackage', 'Work Package', 'implementation', 'impl'], ['Deliverable', 'Deliverable', 'implementation', 'impl'],
    ['ImplementationEvent', 'Implementation Event', 'implementation', 'impl'], ['Plateau', 'Plateau', 'implementation', 'impl'], ['Gap', 'Gap', 'implementation', 'impl'],
    ['Grouping', 'Grouping', 'other', 'other'], ['Location', 'Location', 'other', 'other']
  ];
  // map shape per aspect (Orbweave node shapes)
  const ASPECT_SHAPE = { active: 'square', behavior: 'circle', passive: 'diamond', composite: 'hexagon', strategy: 'octagon', motivation: 'star', impl: 'triangle', other: 'hexagon' };
  const ELEMENTS = {};
  for (const [key, label, layer, aspect] of EL_LIST) ELEMENTS[key] = { key, label, layer, aspect, color: LAYER[layer].color, shape: ASPECT_SHAPE[aspect] };

  /* ---------------- relationship types ---------------- */
  const LETTER = { a: 'Access', c: 'Composition', f: 'Flow', g: 'Aggregation', i: 'Assignment', n: 'Influence', o: 'Association', r: 'Realization', s: 'Specialization', t: 'Triggering', v: 'Serving' };
  const REL_ORDER = ['Composition', 'Aggregation', 'Assignment', 'Realization', 'Serving', 'Access', 'Influence', 'Triggering', 'Flow', 'Specialization', 'Association'];
  // phrase: how it reads from the source side; inverse: from the target side. `moves`: tick "something moves along it" in Orbweave.
  const RELS = {
    Composition: { letter: 'c', label: 'Composition', phrase: 'is composed of', inverse: 'is part of', color: '#b79cff', moves: false },
    Aggregation: { letter: 'g', label: 'Aggregation', phrase: 'aggregates', inverse: 'is aggregated into', color: '#a8b3cf', moves: false },
    Assignment: { letter: 'i', label: 'Assignment', phrase: 'is assigned to', inverse: 'has assigned', color: '#7be0c3', moves: false },
    Realization: { letter: 'r', label: 'Realization', phrase: 'realizes', inverse: 'is realized by', color: '#f4a6e0', moves: false },
    Serving: { letter: 'v', label: 'Serving', phrase: 'serves', inverse: 'is served by', color: '#6ea8ff', moves: false },
    Access: { letter: 'a', label: 'Access', phrase: 'accesses', inverse: 'is accessed by', color: '#9ad06b', moves: false },
    Influence: { letter: 'n', label: 'Influence', phrase: 'influences', inverse: 'is influenced by', color: '#ff8a5c', moves: false },
    Triggering: { letter: 't', label: 'Triggering', phrase: 'triggers', inverse: 'is triggered by', color: '#ff6b6b', moves: true },
    Flow: { letter: 'f', label: 'Flow', phrase: 'flows to', inverse: 'receives from', color: '#4cc9f0', moves: true },
    Specialization: { letter: 's', label: 'Specialization', phrase: 'is a specialization of', inverse: 'is specialized by', color: '#ffd166', moves: false },
    Association: { letter: 'o', label: 'Association', phrase: 'is associated with', inverse: 'is associated with', color: '#a8b3cf', moves: false, undirectedByDefault: true }
  };
  const ACCESS_MODES = [['Access', 'Access (unspecified)'], ['Read', 'Read'], ['Write', 'Write'], ['ReadWrite', 'Read and write']];
  // extra details a starter connection type carries (Orbweave field definitions: label, kind, options)
  const REL_FIELDS = {
    Access: [{ label: 'Access mode', kind: 'choice', options: 'Access, Read, Write, Read and write' }],
    Influence: [{ label: 'Strength', kind: 'text', options: '' }]
  };

  /* ---------------- allowed-relationship lookup (ArchiMate 3.2 table) ---------------- */
  const INDEX = new Map();
  for (const src of Object.keys(TABLE)) {
    const m = new Map();
    for (const [letters, targets] of TABLE[src]) for (const t of targets) m.set(t, letters);
    INDEX.set(src, m);
  }
  const legalLetters = (src, tgt) => { const m = INDEX.get(src); return (m && m.get(tgt)) || ''; };
  function legalRels(src, tgt) {
    const L = legalLetters(src, tgt);
    return REL_ORDER.filter(k => L.includes(RELS[k].letter));
  }
  const isLegal = (src, tgt, rel) => !!(RELS[rel] && legalLetters(src, tgt).includes(RELS[rel].letter));

  /* ---------------- TOGAF tags (suggested, see README) ---------------- */
  const ADM_PHASES = [
    ['pre', 'Preliminary'], ['A', 'A · Architecture Vision'], ['B', 'B · Business Architecture'], ['C', 'C · Information Systems Architectures'],
    ['D', 'D · Technology Architecture'], ['E', 'E · Opportunities & Solutions'], ['F', 'F · Migration Planning'],
    ['G', 'G · Implementation Governance'], ['H', 'H · Architecture Change Management'], ['RM', 'Requirements Management']
  ];
  const PLATEAUS = [['baseline', 'Baseline (as-is)'], ['transition', 'Transition'], ['target', 'Target (to-be)']];
  function togafDomain(el) {
    const d = ELEMENTS[el]; if (!d) return '';
    if (el === 'DataObject') return 'Data';
    return { strategy: 'Strategy (vision)', business: 'Business', application: 'Application', technology: 'Technology', physical: 'Technology',
      motivation: 'Motivation (requirements)', implementation: 'Implementation & migration', other: '' }[d.layer];
  }
  function suggestedPhases(el) {
    const d = ELEMENTS[el]; if (!d) return [];
    return { strategy: ['pre', 'A', 'RM', 'H'], motivation: ['pre', 'A', 'RM', 'H'], business: ['B'], application: ['C'], technology: ['D'], physical: ['D'],
      implementation: ['E', 'F', 'G'], other: [] }[d.layer];
  }
  const admLabel = k => (ADM_PHASES.find(p => p[0] === k) || [k, k])[1];

  /* ---------------- domains: the four architecture domains, one level above categories ----------------
     Every entry in Enterprise mode belongs to one domain; its category is optional.
     A category belongs to a domain too (its own setting, else the domain of its ArchiMate element). */
  const DOMAINS = [['business', 'Business', '#ffd166'], ['application', 'Application', '#4cc9f0'], ['data', 'Data', '#b79cff'], ['technology', 'Technology', '#9ad06b']];
  const DOMAIN = Object.fromEntries(DOMAINS.map(d => [d[0], { id: d[0], name: d[1], color: d[2] }]));
  const domKey = k => (typeof k === 'string' && DOMAIN[k]) ? k : '';
  function domainOfEl(el) {
    const d = ELEMENTS[el]; if (!d) return '';
    if (el === 'DataObject') return 'data';
    return { strategy: 'business', business: 'business', application: 'application', technology: 'technology', physical: 'technology' }[d.layer] || '';
  }
  const catDomain = t => (t && (domKey(t.domain) || domainOfEl(t.ea && t.ea.el))) || '';
  /* the domain an entry would get if none was set: from its category, else from its own ArchiMate element */
  const suggestDomain = (e, typeById) => domKey(e && e.domain) || catDomain(typeById && typeById.get && typeById.get(e && e.type)) || domainOfEl(e && e.eaEl);
  /* give every entry that has no domain the one it can be worked out from; returns how many were set (changes the model it is given) */
  function fillDomains(model) {
    const tb = new Map((model.types || []).map(t => [t.id, t]));
    let n = 0;
    for (const e of model.entries || []) if (!domKey(e.domain)) { const d = suggestDomain(e, tb); if (d) { e.domain = d; n++; } }
    return n;
  }

  /* ---------------- config / small normalisers ---------------- */
  function normCfg(c) {
    c = c && typeof c === 'object' ? c : {};
    const sd = Math.round(+c.staleDays);
    return { on: !!c.on, strict: !!c.strict, diagram: c.diagram !== false, staleDays: Number.isFinite(sd) ? Math.max(30, Math.min(3650, sd)) : 365, version: '3.2' };
  }
  const elKey = k => (typeof k === 'string' && ELEMENTS[k]) ? k : '';
  const relKey = k => (typeof k === 'string' && RELS[k]) ? k : '';
  function elOf(entry, typeById) {
    if (entry && elKey(entry.eaEl)) return entry.eaEl;
    const t = entry && typeById && typeById.get ? typeById.get(entry.type) : null;
    return (t && t.ea && elKey(t.ea.el)) || '';
  }
  const idx = arr => new Map(arr.map(x => [x.id, x]));
  const isRetired = e => /retire|archiv|decom|obsolete|sunset|dropped|cancel/i.test(e.status || '');

  /* ---------------- audit: the "model check" ---------------- */
  // resolve what a link means in ArchiMate terms
  function linkInfo(owner, link, byId, typeById, relById) {
    const target = byId.get(link.to), rel = relById.get(link.rel);
    const rk = rel && rel.ea && relKey(rel.ea.rel);
    const a = elOf(owner, typeById), b = target ? elOf(target, typeById) : '';
    if (!rk) return { status: 'unmapped-rel', owner, target, rel, relKey: '', src: a, tgt: b };
    if (!a || !b) return { status: 'unmapped-el', owner, target, rel, relKey: rk, src: a, tgt: b };
    const rev = !!(rel.ea && rel.ea.rev);
    const src = rev ? b : a, tgt = rev ? a : b;
    const sourceEntry = rev ? target : owner, targetEntry = rev ? owner : target;
    const ok = isLegal(src, tgt, rk);
    return { status: ok ? 'ok' : 'invalid', owner, target, rel, relKey: rk, src, tgt, rev, sourceEntry, targetEntry, legal: legalRels(src, tgt) };
  }
  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '').trim());
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const t = Date.parse(s); return Number.isFinite(t) ? t : NaN;
  }
  function audit(model, now) {
    now = now || Date.now();
    const types = model.types || [], rels = model.relations || [], entries = model.entries || [];
    const cfg = normCfg(model.ea), typeById = idx(types), relById = idx(rels), byId = idx(entries);
    const res = { cfg, entries: entries.length, byLayer: {}, byEl: {}, unmappedCats: [], unmappedRels: [], unmappedEntries: [],
      links: 0, ok: 0, invalid: [], unmappedLinks: 0, noOwner: [], noLifecycle: [], stale: [], neverReviewed: [], orphans: [], noDomain: [], byDomain: {} };
    const catCount = new Map();
    for (const e of entries) {
      const el = elOf(e, typeById);
      catCount.set(e.type, (catCount.get(e.type) || 0) + 1);
      if (domKey(e.domain)) res.byDomain[e.domain] = (res.byDomain[e.domain] || 0) + 1; else res.noDomain.push(e);
      if (!el) { res.unmappedEntries.push(e); continue; }
      const L = ELEMENTS[el].layer;
      res.byLayer[L] = (res.byLayer[L] || 0) + 1; res.byEl[el] = (res.byEl[el] || 0) + 1;
      if (isRetired(e)) continue;
      if (!String(e.owner || '').trim()) res.noOwner.push(e);
      if (!String(e.status || '').trim()) res.noLifecycle.push(e);
      const rv = parseDate(e.reviewed);
      if (!String(e.reviewed || '').trim()) res.neverReviewed.push(e);
      else if (Number.isFinite(rv) && now - rv > cfg.staleDays * 864e5) res.stale.push(e);
    }
    for (const t of types) if (!(t.ea && elKey(t.ea.el)) && catCount.get(t.id)) res.unmappedCats.push(t);
    const relCount = new Map();
    const touched = new Set();
    for (const e of entries) for (const l of e.links || []) {
      if (!byId.has(l.to)) continue;
      res.links++; relCount.set(l.rel, (relCount.get(l.rel) || 0) + 1);
      touched.add(e.id); touched.add(l.to);
      const info = linkInfo(e, l, byId, typeById, relById);
      if (info.status === 'ok') res.ok++;
      else if (info.status === 'invalid') res.invalid.push(Object.assign({ link: l }, info));
      else res.unmappedLinks++;
    }
    for (const r of rels) if (!(r.ea && relKey(r.ea.rel)) && relCount.get(r.id)) res.unmappedRels.push(r);
    for (const e of entries) if (!touched.has(e.id)) res.orphans.push(e);
    return res;
  }

  /* ---------------- XML helpers ---------------- */
  const BAD_XML = /[^\x09\x0A\x0D\x20-퟿-�\u{10000}-\u{10FFFF}]/gu;
  const xe = s => String(s ?? '').replace(BAD_XML, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NS = 'http://www.opengroup.org/xsd/archimate/3.0/';

  /* ---------------- export: ArchiMate Model Exchange File ---------------- */
  const norm = s => String(s || '').trim().toLowerCase();
  const fieldByLabel = (owner, re) => (owner.fields || []).find(f => re.test(norm(f.label)));
  const detailVal = (rel, link, re) => { const f = fieldByLabel(rel, re); return f ? String((link.d && link.d[f.key]) || '').trim() : ''; };
  function accessEnum(v) {
    const s = norm(v).replace(/[^a-z]/g, '');
    return s === 'readwrite' || s === 'readandwrite' || s === 'rw' ? 'ReadWrite' : s === 'read' ? 'Read' : s === 'write' ? 'Write' : 'Access';
  }
  const INFLUENCE_RE = /^[+\-]{1,2}$|^\d{1,2}$/;

  function toExchangeXML(model, opts) {
    opts = opts || {};
    const lang = opts.lang || 'en', name = opts.name || 'Orbweave model';
    const types = model.types || [], rels = model.relations || [], entries = model.entries || [];
    const typeById = idx(types), relById = idx(rels), byId = idx(entries);
    const stats = { elements: 0, skippedEntries: 0, relationships: 0, downgraded: 0, skippedLinks: 0, byDowngrade: {}, skippedReasons: {} };
    const used = new Set(['id-orbweave-model']);
    const mkId = (prefix, raw) => { let b = prefix + String(raw).replace(/[^A-Za-z0-9_.\-]/g, '_'), id = b, n = 1; while (used.has(id)) id = b + '-' + (++n); used.add(id); return id; };
    const propDefs = new Map();             // name -> id
    const propId = nm => { if (!propDefs.has(nm)) propDefs.set(nm, 'propid-' + (propDefs.size + 1)); return propDefs.get(nm); };
    const propsXML = (pairs, ind) => {
      const out = pairs.filter(p => p[1] !== '' && p[1] != null).map(([k, v]) => `${ind}  <property propertyDefinitionRef="${propId(k)}">\n${ind}    <value xml:lang="${lang}">${xe(v)}</value>\n${ind}  </property>`);
      return out.length ? `${ind}<properties>\n${out.join('\n')}\n${ind}</properties>\n` : '';
    };
    const idOf = new Map();                 // entry id -> exported identifier
    const folders = {};                     // layer -> [identifier]
    const elXML = [];
    for (const e of entries) {
      const el = elOf(e, typeById);
      if (!el) { stats.skippedEntries++; continue; }
      const id = mkId('id-', e.id); idOf.set(e.id, id);
      (folders[ELEMENTS[el].layer] = folders[ELEMENTS[el].layer] || []).push(id);
      const t = typeById.get(e.type) || { fields: [] };
      const props = [['Orbweave category', t.name || ''], ['Lifecycle', e.status], ['Owner', e.owner], ['Last reviewed', e.reviewed], ['Privacy label', e.classification],
        ['Confidence', e.conf], ['Source', e.source], ['Full name', e.full], ['Also called', (e.aliases || []).join('; ')], ['Summary', e.desc ? e.summary : ''], ['Where', e.where],
        ['Contact', e.contact], ['Tags', (e.tags || []).join('; ')], ['TOGAF state', (PLATEAUS.find(p => p[0] === e.plateau) || [0, ''])[1]],
        ['TOGAF ADM phase', e.adm ? admLabel(e.adm) : ''], ['TOGAF domain', togafDomain(el)], ['Orbweave domain', domKey(e.domain) ? DOMAIN[e.domain].name : '']];
      for (const f of t.fields || []) props.push([f.label, String((e.custom && e.custom[f.key]) || '')]);
      for (const u of e.urls || []) props.push([u.label || 'Link', u.url]);
      const doc = (e.desc || e.summary || '').trim();
      elXML.push(`    <element identifier="${id}" xsi:type="${el}">\n      <name xml:lang="${lang}">${xe((e.name || '').trim() || '(untitled)')}</name>\n` +
        (doc ? `      <documentation xml:lang="${lang}">${xe(doc)}</documentation>\n` : '') + propsXML(props, '      ') + '    </element>');
      stats.elements++;
    }
    const relXML = [], relIds = [];
    for (const e of entries) for (const l of e.links || []) {
      const info = linkInfo(e, l, byId, typeById, relById);
      const why = r => { stats.skippedLinks++; stats.skippedReasons[r] = (stats.skippedReasons[r] || 0) + 1; };
      if (!byId.has(l.to)) continue;
      if (info.status === 'unmapped-rel') { why('connection type has no ArchiMate relationship'); continue; }
      if (info.status === 'unmapped-el') { why('an end has no ArchiMate element type'); continue; }
      const rel = info.rel; let key = info.relKey, srcE = info.sourceEntry, tgtE = info.targetEntry, intended = '';
      if (info.status === 'invalid') {
        const asc = isLegal(info.src, info.tgt, 'Association');
        if (!asc) { why('no relationship is allowed between these element types'); continue; }
        intended = `${key} (${ELEMENTS[info.src].label} to ${ELEMENTS[info.tgt].label} is not allowed in ArchiMate ${normCfg().version})`;
        stats.downgraded++; const dk = `${key}: ${ELEMENTS[info.src].label} → ${ELEMENTS[info.tgt].label}`; stats.byDowngrade[dk] = (stats.byDowngrade[dk] || 0) + 1;
        key = 'Association';
      }
      const sid = idOf.get(srcE.id), tid = idOf.get(tgtE.id);
      if (!sid || !tid) { why('an end was not exported'); continue; }
      const id = mkId('id-', l.id); relIds.push(id);
      let attrs = '';
      if (key === 'Access') attrs = ` accessType="${accessEnum(detailVal(rel, l, /access/))}"`;
      else if (key === 'Influence') { const m = detailVal(rel, l, /strength|modifier/); if (INFLUENCE_RE.test(m)) attrs = ` modifier="${xe(m)}"`; }
      else if (key === 'Association') attrs = ` isDirected="${!rel.sym}"`;
      const nm = detailVal(rel, l, /^(what moves|name|label|service name)/) || (l.note || '').trim();
      const props = [['Orbweave connection type', rel.name]];
      if (intended) props.push(['Orbweave intended relationship', intended]);
      for (const f of rel.fields || []) { const v = String((l.d && l.d[f.key]) || '').trim(); if (v) props.push([f.label, v]); }
      if (l.note && l.note.trim() && l.note.trim() !== nm) props.push(['Note', l.note.trim()]);
      relXML.push(`    <relationship identifier="${id}" source="${sid}" target="${tid}" xsi:type="${key}"${attrs}>\n` +
        (nm ? `      <name xml:lang="${lang}">${xe(nm)}</name>\n` : '') + propsXML(props, '      ') + '    </relationship>');
      stats.relationships++;
    }
    let org = '';
    if (opts.folders !== false) {
      const item = (label, ids) => `    <item>\n      <label xml:lang="${lang}">${xe(label)}</label>\n${ids.map(i => `      <item identifierRef="${i}" />\n`).join('')}    </item>\n`;
      const parts = LAYERS.filter(L => folders[L.id] && folders[L.id].length).map(L => item(L.name, folders[L.id]));
      if (relIds.length) parts.push(item('Relations', relIds));
      if (parts.length) org = `  <organizations>\n${parts.join('')}  </organizations>\n`;
    }
    const pd = [...propDefs.entries()].map(([nm, id]) => `    <propertyDefinition identifier="${id}" type="string">\n      <name xml:lang="${lang}">${xe(nm)}</name>\n    </propertyDefinition>`);
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<model xmlns="${NS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n` +
      `  xsi:schemaLocation="${NS} http://www.opengroup.org/xsd/archimate/3.1/archimate3_Diagram.xsd"\n  identifier="id-orbweave-model">\n` +
      `  <name xml:lang="${lang}">${xe(name)}</name>\n` +
      (elXML.length ? `  <elements>\n${elXML.join('\n')}\n  </elements>\n` : '') +
      (relXML.length ? `  <relationships>\n${relXML.join('\n')}\n  </relationships>\n` : '') + org +
      (pd.length ? `  <propertyDefinitions>\n${pd.join('\n')}\n  </propertyDefinitions>\n` : '') + '</model>\n';
    return { xml, stats };
  }

  /* ---------------- XML parser (small, no DTD / entity expansion, so it is safe on any file) ---------------- */
  function parseXML(src) {
    const s = String(src).replace(/^﻿/, ''), n = s.length;
    const root = { name: '#root', attrs: {}, children: [], text: '' }, stack = [root];
    const dec = t => t.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, e) => {
      if (e[0] === '#') { const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch (_) { return ''; } }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e];
    });
    const fail = m => { throw new Error('This is not a valid XML file (' + m + ').'); };
    let i = 0, nodes = 0;
    while (i < n) {
      const lt = s.indexOf('<', i), top = stack[stack.length - 1];
      if (lt < 0) { top.text += dec(s.slice(i)); break; }
      if (lt > i) top.text += dec(s.slice(i, lt));
      if (s.startsWith('<!--', lt)) { const e = s.indexOf('-->', lt + 4); if (e < 0) fail('unterminated comment'); i = e + 3; continue; }
      if (s.startsWith('<![CDATA[', lt)) { const e = s.indexOf(']]>', lt); if (e < 0) fail('unterminated CDATA'); top.text += s.slice(lt + 9, e); i = e + 3; continue; }
      if (s.startsWith('<?', lt)) { const e = s.indexOf('?>', lt); if (e < 0) fail('unterminated declaration'); i = e + 2; continue; }
      if (/^<!doctype/i.test(s.slice(lt, lt + 9))) fail('a DOCTYPE is not allowed in an exchange file');
      if (s.startsWith('<!', lt)) { let d = 0, j = lt + 2; for (; j < n; j++) { const c = s[j]; if (c === '[') d++; else if (c === ']') d--; else if (c === '>' && d <= 0) break; } i = j + 1; continue; }
      if (s[lt + 1] === '/') {
        const e = s.indexOf('>', lt); if (e < 0) fail('unterminated tag');
        if (stack.length < 2) fail('unexpected closing tag');
        stack.pop(); i = e + 1; continue;
      }
      const m = /^<([^\s\/>]+)/.exec(s.slice(lt, lt + 300)); if (!m) fail('bad tag');
      const node = { name: m[1], attrs: {}, children: [], text: '' };
      let j = lt + m[0].length, selfClose = false;
      for (;;) {
        while (j < n && /\s/.test(s[j])) j++;
        if (s[j] === '/' && s[j + 1] === '>') { selfClose = true; j += 2; break; }
        if (s[j] === '>') { j++; break; }
        if (j >= n) fail('unterminated tag');
        const am = /([^\s=\/>]+)\s*=\s*("([^"]*)"|'([^']*)')/y; am.lastIndex = j;
        const r = am.exec(s); if (!r) fail('bad attribute');
        node.attrs[r[1]] = dec(r[3] !== undefined ? r[3] : r[4]); j = am.lastIndex;
      }
      if (++nodes > 2e6 || stack.length > 200) fail('too large or too deeply nested');
      top.children.push(node);
      if (!selfClose) stack.push(node);
      i = j;
    }
    if (stack.length !== 1) fail('unclosed tag');
    return root.children[0] || fail('empty');
  }
  const local = nm => String(nm).split(':').pop();
  const kids = (nd, nm) => nd.children.filter(c => local(c.name) === nm);
  const kid = (nd, nm) => kids(nd, nm)[0];
  const attr = (nd, nm) => { for (const k of Object.keys(nd.attrs)) if (k === nm || k.endsWith(':' + nm)) return nd.attrs[k]; return undefined; };
  const langText = (nd, nm) => { const k = kids(nd, nm); const pick = k.find(x => attr(x, 'lang') === 'en') || k[0]; return pick ? pick.text : ''; };

  /* ---------------- import: parse an exchange file into a neutral structure ---------------- */
  function parseExchange(text) {
    const m = parseXML(text);
    if (local(m.name) !== 'model') throw new Error('This XML file is not an ArchiMate exchange file (no <model> at the top).');
    const warnings = [], defs = new Map();
    const pdEl = kid(m, 'propertyDefinitions');
    if (pdEl) for (const d of kids(pdEl, 'propertyDefinition')) defs.set(attr(d, 'identifier'), langText(d, 'name'));
    const props = nd => {
      const out = [], p = kid(nd, 'properties'); if (!p) return out;
      for (const x of kids(p, 'property')) { const k = defs.get(attr(x, 'propertyDefinitionRef')); const v = (kid(x, 'value') || { text: '' }).text; if (k) out.push([k, v]); }
      return out;
    };
    const elements = [], relationships = [];
    const els = kid(m, 'elements');
    if (els) for (const e of kids(els, 'element')) {
      const type = attr(e, 'type');
      if (!ELEMENTS[type]) { warnings.push(`Skipped an element of type “${type}” (not supported: ${type && /Junction/.test(type) ? 'junctions are not imported' : 'unknown type'}).`); elements.push({ id: attr(e, 'identifier'), type, skipped: true }); continue; }
      elements.push({ id: attr(e, 'identifier'), type, name: langText(e, 'name'), doc: langText(e, 'documentation'), props: props(e) });
    }
    const rs = kid(m, 'relationships');
    if (rs) for (const r of kids(rs, 'relationship')) {
      const type = attr(r, 'type');
      if (!RELS[type]) { warnings.push(`Skipped a relationship of type “${type}”.`); continue; }
      relationships.push({ id: attr(r, 'identifier'), type, source: attr(r, 'source'), target: attr(r, 'target'), name: langText(r, 'name'), doc: langText(r, 'documentation'),
        props: props(r), accessType: attr(r, 'accessType'), modifier: attr(r, 'modifier'), isDirected: attr(r, 'isDirected') === 'true' });
    }
    return { name: langText(m, 'name'), elements, relationships, warnings, hasViews: !!kid(m, 'views') };
  }

  const PROP_TO_FIELD = { lifecycle: 'status', status: 'status', owner: 'owner', 'last reviewed': 'reviewed', 'privacy label': 'classification', confidence: 'conf',
    source: 'source', 'full name': 'full', summary: 'summary', where: 'where', contact: 'contact' };
  const SKIP_PROPS = new Set(['orbweave category', 'orbweave domain', 'blueprint category', 'togaf domain', 'togaf state', 'togaf adm phase', 'also called', 'tags']);

  /* merge a parsed exchange file into a plain model; returns { model, stats } and never deletes anything */
  function mergeImport(model, parsed, ctx) {
    ctx = ctx || {};
    const uid = ctx.uid || (p => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4));
    const now = ctx.now || Date.now();
    const out = JSON.parse(JSON.stringify(model || {}));
    out.types = out.types || []; out.relations = out.relations || []; out.entries = out.entries || [];
    out.ea = Object.assign(normCfg(out.ea), { on: true });
    const stats = { added: 0, updated: 0, linksAdded: 0, linksUpdated: 0, linksSkipped: 0, categoriesAdded: 0, connectionTypesAdded: 0 };
    const warnings = parsed.warnings.slice();
    const usedColors = () => new Set(out.types.map(t => (t.color || '').toLowerCase()));
    const typeFor = key => {
      let t = out.types.find(x => x.ea && x.ea.el === key);
      if (t) return t;
      const d = ELEMENTS[key];
      t = { id: uid('t'), name: d.label, color: d.color, shape: d.shape, glyph: '', fields: [], ea: { el: key } };
      if (domainOfEl(key)) t.domain = domainOfEl(key);
      out.types.push(t); stats.categoriesAdded++; return t;
    };
    const relFor = (key, directed) => {
      let r = out.relations.find(x => x.ea && x.ea.rel === key && !x.ea.rev && (key !== 'Association' || !!x.sym === !directed));
      if (r) return r;
      const d = RELS[key], sym = key === 'Association' && !directed;
      r = { id: uid('r'), name: d.phrase, inverse: sym ? d.phrase : d.inverse, sym, flow: d.moves, color: d.color,
        fields: (REL_FIELDS[key] || []).map(f => ({ key: uid('f'), label: f.label, kind: f.kind, options: f.options })), ea: { rel: key, rev: false } };
      out.relations.push(r); stats.connectionTypesAdded++; return r;
    };
    const byXid = new Map();
    for (const e of out.entries) { byXid.set('id-' + e.id, e); if (e.xid) byXid.set(e.xid, e); }
    const taken = new Set(out.entries.map(e => e.id));
    const idMap = new Map();
    for (const x of parsed.elements) {
      if (x.skipped) continue;
      let e = byXid.get(x.id);
      const t = typeFor(x.type), isNew = !e;
      if (isNew) {
        let id = /^id-[A-Za-z0-9_.\-]+$/.test(x.id) ? x.id.slice(3) : uid('e');
        while (taken.has(id)) id = uid('e'); taken.add(id);
        e = { id, type: t.id, name: '', full: '', aliases: [], summary: '', desc: '', status: '', conf: '', importance: 0, classification: '', source: '', reviewed: '', where: '', contact: '',
          urls: [], tags: [], custom: {}, links: [], image: null, noauto: true, pinned: false, starred: false, created: now, updated: now, xid: x.id };
        out.entries.push(e); byXid.set(x.id, e); stats.added++;
      } else { stats.updated++; e.updated = now; }
      e.name = x.name || e.name; if (x.doc) e.desc = x.doc;
      { const dp = x.props.find(q => q[0].trim().toLowerCase() === 'orbweave domain'); const dn = dp && DOMAINS.find(z => z[1].toLowerCase() === dp[1].trim().toLowerCase() || z[0] === dp[1].trim().toLowerCase());
        if (dn) e.domain = dn[0]; else if (!domKey(e.domain)) e.domain = domainOfEl(x.type) || e.domain; }
      const tt = out.types.find(z => z.id === e.type) || t;
      for (const [k, v] of x.props) {
        const lk = k.trim().toLowerCase();
        if (lk === 'togaf state') { const pl = PLATEAUS.find(z => z[1].toLowerCase() === v.trim().toLowerCase() || z[0] === v.trim().toLowerCase()); e.plateau = pl ? pl[0] : e.plateau; continue; }
        if (lk === 'togaf adm phase') { const ph = ADM_PHASES.find(z => z[1].toLowerCase() === v.trim().toLowerCase() || z[0].toLowerCase() === v.trim().toLowerCase()); e.adm = ph ? ph[0] : e.adm; continue; }
        if (SKIP_PROPS.has(lk)) { if (lk === 'also called' && v) e.aliases = v.split(';').map(s => s.trim()).filter(Boolean); if (lk === 'tags' && v) e.tags = v.split(';').map(s => s.trim()).filter(Boolean); continue; }
        if (PROP_TO_FIELD[lk]) { e[PROP_TO_FIELD[lk]] = v; continue; }
        let f = (tt.fields || []).find(z => z.label.trim().toLowerCase() === lk);
        if (!f) { f = { key: uid('f'), label: k, kind: 'text', options: '' }; tt.fields = tt.fields || []; tt.fields.push(f); }
        e.custom = e.custom || {}; e.custom[f.key] = v;
      }
      idMap.set(x.id, e);
    }
    const linkIds = new Set();
    for (const e of out.entries) for (const l of e.links || []) linkIds.add(l.id);
    for (const r of parsed.relationships) {
      const a = idMap.get(r.source) || byXid.get(r.source), b = idMap.get(r.target) || byXid.get(r.target);
      if (!a || !b) { stats.linksSkipped++; continue; }
      let l = null, owner = a;
      for (const e of out.entries) { const f = (e.links || []).find(z => 'id-' + z.id === r.id || z.xid === r.id); if (f) { l = f; owner = e; break; } }
      const isNew = !l;
      if (isNew) {
        let id = /^id-[A-Za-z0-9_.\-]+$/.test(r.id) ? r.id.slice(3) : uid('l');
        while (linkIds.has(id)) id = uid('l'); linkIds.add(id);
        const rel = relFor(r.type, r.type === 'Association' ? r.isDirected : false);
        l = { id, to: b.id, rel: rel.id, note: '', d: {}, xid: r.id }; a.links = a.links || []; a.links.push(l); stats.linksAdded++;
      } else stats.linksUpdated++;
      const relDef = out.relations.find(z => z.id === l.rel) || {};
      const setDetail = (re, v) => { const f = fieldByLabel(relDef, re); if (f && v) { l.d = l.d || {}; l.d[f.key] = v; return true; } return false; };
      const noteBits = [];
      if (r.name && !setDetail(/^(what moves|name|label|service name)/, r.name)) l.note = l.note || r.name;
      if (r.type === 'Access' && r.accessType) { const lab = ACCESS_MODES.find(z => z[0] === r.accessType); if (!setDetail(/access/, lab ? (lab[0] === 'ReadWrite' ? 'Read and write' : lab[0]) : r.accessType)) noteBits.push('Access: ' + r.accessType); }
      if (r.type === 'Influence' && r.modifier && !setDetail(/strength|modifier/, r.modifier)) noteBits.push('Strength: ' + r.modifier);
      for (const [k, v] of r.props) { if (/^(orbweave|blueprint) /i.test(k) || !v) continue; if (!setDetail(new RegExp('^' + k.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'), v)) noteBits.push(k + ': ' + v); }
      if (noteBits.length) l.note = [l.note, noteBits.join('; ')].filter(Boolean).join(' · ');
    }
    return { model: out, stats, warnings };
  }

  /* ---------------- starter pack ---------------- */
  // ids are stable so adding the pack twice never duplicates
  function starterConnections(model) {
    const have = new Map((model.relations || []).filter(r => r.ea && r.ea.rel && !r.ea.rev).map(r => [r.ea.rel + (r.sym ? ':u' : ':d'), r]));
    const add = [];
    for (const k of REL_ORDER) {
      const d = RELS[k], sym = !!d.undirectedByDefault;
      if (have.has(k + (sym ? ':u' : ':d'))) continue;
      add.push({ id: 'r-ea-' + k.toLowerCase(), name: d.phrase, inverse: sym ? d.phrase : d.inverse, sym, flow: d.moves, color: d.color,
        fields: (REL_FIELDS[k] || []).map((f, i) => ({ key: 'f' + (i + 1), label: f.label, kind: f.kind, options: f.options })), ea: { rel: k, rev: false } });
    }
    return add;
  }
  // suggest the element type for an existing category name
  const NAME_HINTS = [
    [/^application group$|^app group$/i, 'ApplicationComponent'], [/^application$|^app$|^apps$|^system$|^software$/i, 'ApplicationComponent'],
    [/^system group$/i, 'Grouping'], [/^group(ing)?$/i, 'Grouping'], [/building block|^abb$|^capabilit/i, 'Capability'],
    [/trigger|^job$|^task$|^batch/i, 'ApplicationProcess'], [/^data( object| set)?$|^database$/i, 'DataObject'], [/^interface$|^api$/i, 'ApplicationInterface'],
    [/^service$/i, 'ApplicationService'], [/^server$|^node$|^host$|^vm$/i, 'Node'], [/^person$|^people$|^actor$|^owner$|^user$/i, 'BusinessActor'], [/^role$/i, 'BusinessRole'],
    [/^process$/i, 'BusinessProcess'], [/^function$/i, 'BusinessFunction'], [/^location$|^place$/i, 'Location'], [/^goal$/i, 'Goal'], [/^requirement$/i, 'Requirement'],
    [/^principle$/i, 'Principle'], [/^stakeholder$/i, 'Stakeholder'], [/^project$|^work ?package$/i, 'WorkPackage']
  ];
  const suggestElement = name => { const n = String(name || '').trim(); const h = NAME_HINTS.find(x => x[0].test(n)); return h ? h[1] : ''; };

  // Lookups keyed by text that can come from a file: no inherited keys ('__proto__', 'constructor', ...)
  for (const o of [LAYER, ELEMENTS, RELS, LETTER, REL_FIELDS, ASPECT_SHAPE, PROP_TO_FIELD, DOMAIN]) Object.setPrototypeOf(o, null);

  const api = { VERSION: '3.2', LAYERS, LAYER, ELEMENTS, EL_LIST, RELS, REL_ORDER, LETTER, REL_FIELDS, ACCESS_MODES, ADM_PHASES, PLATEAUS,
    legalLetters, legalRels, isLegal, togafDomain, suggestedPhases, admLabel, DOMAINS, DOMAIN, domKey, domainOfEl, catDomain, suggestDomain, fillDomains, normCfg, elKey, relKey, elOf, isRetired, linkInfo, audit, parseDate,
    toExchangeXML, parseXML, parseExchange, mergeImport, starterConnections, suggestElement, ASPECT_SHAPE };
  if (typeof module === 'object' && module.exports) module.exports = api; else g.EA = api;
})(typeof window !== 'undefined' ? window : globalThis);
