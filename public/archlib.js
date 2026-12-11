'use strict';
/* =====================================================================
   ORBWEAVE architecture views: stakeholders, concerns, viewpoints, views.
   Pure logic, no DOM and no Orbweave globals (needs EA from ea.js only to read an entry's ArchiMate element).

   The chain follows ISO/IEC/IEEE 42010, which TOGAF and ArchiMate both build on:
     stakeholder  has  concerns  ->  a viewpoint says how to look at them  ->  a view applies that viewpoint to this workspace.
   Saved in the model as four optional lists:
     stakeholders [{id,name,role,note}]
     concerns     [{id,name,note,stakeholders:[id]}]
     viewpoints   [{id,name,desc,stakeholders:[id],concerns:[id],technique,elements:[ArchiMate key],types:[category id],domains:[key],guidance}]
     views        [{id,name,viewpoint,concerns:[id],filter,note}]       viewpoint = a user viewpoint id, or 'bi:<key>' for a built-in one
   The built-in library below is NOT saved in the model. All wording in it is Orbweave's own, written from the structure of the two
   sources named in each entry's `source`; the sources' own text is not reproduced. The element lists are a reading of which ArchiMate
   elements each viewpoint is about (for the TOGAF views that reading is Orbweave's, TOGAF itself does not name ArchiMate elements).
   ===================================================================== */
(function (g) {
  const ids = () => 'x' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const str = (v, n) => String(v ?? '').slice(0, n);
  const uniq = a => [...new Set(a)];
  const list = (v, f) => Array.isArray(v) ? uniq(v.filter(x => typeof x === 'string' && x && (!f || f(x)))) : [];
  const TECH = ['diagram', 'catalog'];

  /* ---------------- element groups ---------------- */
  const BEH = p => [p + 'Function', p + 'Process', p + 'Interaction', p + 'Event'];
  const BUS_ACTIVE = ['BusinessActor', 'BusinessRole', 'BusinessCollaboration', 'BusinessInterface'];
  const BUS_BEH = BEH('Business');
  const APP_ACTIVE = ['ApplicationComponent', 'ApplicationCollaboration', 'ApplicationInterface'];
  const APP_BEH = [...BEH('Application'), 'ApplicationService'];
  const TECH_ACTIVE = ['Node', 'Device', 'SystemSoftware', 'TechnologyCollaboration', 'TechnologyInterface', 'Path', 'CommunicationNetwork'];
  const TECH_BEH = [...BEH('Technology'), 'TechnologyService'];
  const PHYS = ['Equipment', 'Facility', 'DistributionNetwork', 'Material'];
  const CORE = [...BUS_ACTIVE, ...BUS_BEH, 'BusinessService', 'BusinessObject', 'Contract', 'Representation', 'Product', ...APP_ACTIVE, ...APP_BEH, 'DataObject',
    ...TECH_ACTIVE, ...TECH_BEH, 'Artifact', ...PHYS, 'Location', 'Grouping'];
  const G = ['Grouping'];

  /* ---------------- built-in library ---------------- */
  const AM = 'ArchiMate 3.2 example viewpoints', TG = 'TOGAF 9.1 recommended views';
  const mk = (key, source, name, desc, stakeholders, concerns, elements, o = {}) =>
    ({ id: 'bi:' + key, builtin: true, source, name, desc, stakeholders, concerns, technique: o.technique || 'diagram', elements: uniq(elements), types: [], domains: [], guidance: o.guidance || '' });
  const BUILTIN = [
    /* ---- TOGAF ---- */
    mk('tg-business', TG, 'Business architecture', 'What the business does and who does it, in terms the people who use the systems recognise: people, processes, functions and the information they handle.',
      ['Users of the systems'], ['People and roles', 'Processes and functions', 'Business information', 'Usability', 'Performance'],
      [...BUS_ACTIVE, ...BUS_BEH, 'BusinessService', 'BusinessObject', 'Contract', 'Representation', 'Product', 'Location', ...G]),
    mk('tg-security', TG, 'Enterprise security', 'Where access to the systems is controlled and where data could be tampered with: who can reach what, and over which paths.',
      ['Security engineers'], ['Only permitted parties get access', 'Protection from unauthorised change'],
      ['Node', 'Device', 'SystemSoftware', 'CommunicationNetwork', 'Path', 'TechnologyInterface', ...APP_ACTIVE, 'DataObject', 'Principle', 'Requirement', 'Constraint', ...G]),
    mk('tg-software', TG, 'Software engineering', 'How the software is split into parts, how those parts reuse each other and move between platforms.',
      ['Software engineers'], ['Development approach', 'Modularity and reuse', 'Portability', 'Migration and interoperability'],
      [...APP_ACTIVE, ...APP_BEH, 'DataObject', 'SystemSoftware', 'Artifact', ...G]),
    mk('tg-system', TG, 'System engineering', 'How the systems are put together on hardware and system software, and what each part needs from the others.',
      ['Systems engineers'], ['Where components are', 'Changing and reusing components', 'Availability', 'Understanding system requirements'],
      ['Node', 'Device', 'SystemSoftware', 'TechnologyCollaboration', 'TechnologyInterface', 'Path', 'CommunicationNetwork', 'ApplicationComponent', 'Artifact', 'Location', ...G]),
    mk('tg-comms', TG, 'Communications engineering', 'The networks and communication services the organisation relies on, and where they run.',
      ['Communications engineers'], ['Where network services are', 'Changing and reusing network services', 'Availability', 'Understanding network needs'],
      ['CommunicationNetwork', 'Path', 'Node', 'Device', 'TechnologyInterface', 'TechnologyService', 'TechnologyCollaboration', 'Location', ...G]),
    mk('tg-dataflow', TG, 'Data flow', 'How data moves between applications and who or what stores, processes and archives it.',
      ['Database engineers'], ['Right data to the right place at the right time', 'Storage, retrieval and archiving', 'Data security', 'Access to good-quality data'],
      ['DataObject', 'BusinessObject', 'Representation', ...APP_ACTIVE, 'ApplicationService', 'ApplicationFunction', 'ApplicationProcess', 'Artifact', 'Node', ...G]),
    mk('tg-manage', TG, 'Enterprise manageability', 'How the whole estate is run, changed and kept available by the people who operate it.',
      ['Operations and administration staff', 'Management'], ['Managing the system as a whole', 'Managing change', 'Preventive maintenance', 'Availability during change'],
      ['Node', 'Device', 'SystemSoftware', 'TechnologyService', 'TechnologyProcess', 'TechnologyFunction', 'TechnologyEvent', 'ApplicationComponent', 'ApplicationService', 'BusinessActor', 'BusinessRole', ...G]),
    mk('tg-acquirer', TG, 'Acquirer', 'What could be bought rather than built, and the standards and constraints that a purchase has to meet.',
      ['People who buy components'], ['Which building blocks can be bought', 'Applicable standards and constraints', 'Purchases that fit the architecture'],
      ['ApplicationComponent', 'SystemSoftware', 'Node', 'Device', 'Product', 'Contract', 'Artifact', 'ApplicationService', 'TechnologyService', 'Principle', 'Requirement', 'Constraint', ...G]),
    /* ---- ArchiMate ---- */
    mk('am-org', AM, 'Organization', 'Who is in the organisation, which roles they play and how they work together.',
      ['Enterprise architects', 'Process architects', 'Domain architects', 'Managers', 'Employees', 'Shareholders'], ['Competencies', 'Authority', 'Responsibilities'],
      ['BusinessActor', 'BusinessRole', 'BusinessCollaboration', 'Location', 'BusinessInterface', ...G]),
    mk('am-appstruct', AM, 'Application structure', 'The applications and their interfaces, and the data they hold.',
      ['Application architects', 'Solution architects'], ['Application structure', 'Consistency and completeness', 'Less complexity'],
      [...APP_ACTIVE, 'DataObject', ...G]),
    mk('am-info', AM, 'Information structure', 'The kinds of information the organisation keeps and how they relate, down to the data and files that carry them.',
      ['Domain architects', 'Information architects'], ['Structure and dependencies of data', 'Consistency', 'Completeness'],
      ['BusinessObject', 'Representation', 'DataObject', 'Artifact', 'Meaning', ...G]),
    mk('am-tech', AM, 'Technology', 'The infrastructure: machines, software, networks and the services they provide.',
      ['Infrastructure architects', 'Operations managers'], ['Stability', 'Security', 'Dependencies', 'Infrastructure cost'],
      ['Location', 'Node', 'TechnologyCollaboration', 'Device', 'SystemSoftware', 'TechnologyInterface', 'CommunicationNetwork', 'Path', ...TECH_BEH, 'Artifact', ...G]),
    mk('am-layered', AM, 'Layered', 'Business, application and technology together in one picture, to see how the layers support each other.',
      ['Enterprise architects', 'Process architects', 'Application architects', 'Infrastructure architects', 'Domain architects'], ['Consistency', 'Less complexity', 'Impact of change', 'Flexibility'],
      CORE),
    mk('am-physical', AM, 'Physical', 'The physical world around the IT: buildings, equipment and how they connect to the infrastructure.',
      ['Infrastructure architects', 'Operations managers'], ['How the physical environment relates to the IT infrastructure'],
      ['Location', 'Node', 'Device', ...PHYS, 'Path', 'CommunicationNetwork', ...G]),
    mk('am-product', AM, 'Product', 'What the organisation offers, what it is made of and what value it gives.',
      ['Product developers', 'Product managers', 'Process architects', 'Domain architects'], ['Developing products', 'Value offered'],
      [...BUS_ACTIVE, ...BUS_BEH, 'BusinessService', 'BusinessObject', 'Product', 'Contract', 'ApplicationComponent', 'ApplicationCollaboration', 'ApplicationInterface', ...APP_BEH, 'DataObject', 'TechnologyService', 'Artifact', 'Material', 'Value', ...G]),
    mk('am-appusage', AM, 'Application usage', 'Which business processes and people use which applications and the data they exchange.',
      ['Enterprise architects', 'Process architects', 'Application architects', 'Operations managers'], ['Consistency', 'Completeness', 'Less complexity'],
      [...BUS_ACTIVE.slice(0, 3), ...BUS_BEH, 'BusinessObject', ...APP_ACTIVE, ...APP_BEH, 'DataObject', ...G]),
    mk('am-techusage', AM, 'Technology usage', 'Which applications run on which infrastructure, and what that implies for load and growth.',
      ['Application architects', 'Infrastructure architects', 'Operations managers'], ['Dependencies', 'Performance', 'Scalability'],
      ['ApplicationComponent', 'ApplicationCollaboration', ...BEH('Application'), 'DataObject', 'Node', 'Device', 'TechnologyCollaboration', 'SystemSoftware', 'TechnologyInterface', 'CommunicationNetwork', 'Path', ...TECH_BEH, 'Artifact', ...G]),
    mk('am-bpc', AM, 'Business process cooperation', 'How business processes depend on each other and on the applications and information around them.',
      ['Process architects', 'Domain architects', 'Operations managers'], ['Dependencies between processes', 'Consistency', 'Completeness', 'Responsibilities'],
      [...BUS_ACTIVE, 'Location', ...BUS_BEH, 'BusinessService', 'BusinessObject', 'Representation', 'ApplicationComponent', 'ApplicationCollaboration', 'ApplicationInterface', ...APP_BEH, 'DataObject', ...G]),
    mk('am-appcoop', AM, 'Application cooperation', 'How applications work together: who calls whom and what is exchanged.',
      ['Enterprise architects', 'Process architects', 'Application architects', 'Domain architects'], ['Dependencies between applications', 'Orchestration of services', 'Consistency', 'Less complexity'],
      ['Location', ...APP_ACTIVE, ...APP_BEH, 'DataObject', ...G]),
    mk('am-service', AM, 'Service realization', 'How a business service is produced: the processes behind it and the applications that support them.',
      ['Process architects', 'Domain architects', 'Product managers', 'Operations managers'], ['Value added by processes', 'Consistency', 'Completeness', 'Responsibilities'],
      [...BUS_ACTIVE, ...BUS_BEH, 'BusinessService', 'BusinessObject', 'Representation', 'ApplicationComponent', 'ApplicationCollaboration', 'ApplicationInterface', ...APP_BEH, 'DataObject', ...G]),
    mk('am-deploy', AM, 'Implementation and deployment', 'How applications are built on and deployed to platforms and system software.',
      ['Application architects', 'Domain architects'], ['How application platforms relate to the technology beneath them'],
      [...APP_ACTIVE, ...APP_BEH, 'DataObject', 'SystemSoftware', 'TechnologyInterface', 'Path', ...TECH_BEH, 'Artifact', ...G]),
    mk('am-stakeholder', AM, 'Stakeholder', 'Who has a stake in the architecture, what drives them and what they want from it.',
      ['Stakeholders', 'Business managers', 'Enterprise architects', 'Business analysts', 'Requirements managers'], ['Architecture mission and strategy', 'Motivation'],
      ['Stakeholder', 'Driver', 'Assessment', 'Goal', 'Outcome', ...G]),
    mk('am-goal', AM, 'Goal realization', 'How high-level goals are broken down into principles and requirements that can be checked.',
      ['Stakeholders', 'Business managers', 'Enterprise architects', 'Business analysts', 'Requirements managers'], ['Mission', 'Strategy', 'Tactics', 'Motivation'],
      ['Goal', 'Principle', 'Requirement', 'Constraint', 'Outcome', ...G]),
    mk('am-reqs', AM, 'Requirements realization', 'Which parts of the architecture satisfy which requirements.',
      ['Enterprise architects', 'Business analysts', 'Requirements managers'], ['Strategy', 'Tactics', 'Motivation'],
      ['Goal', 'Principle', 'Requirement', 'Constraint', 'Outcome', 'Value', 'Meaning', 'CourseOfAction', 'Resource', 'Capability', 'ValueStream', ...CORE]),
    mk('am-motivation', AM, 'Motivation', 'The whole motivation picture: stakeholders, drivers, goals, principles and requirements together.',
      ['Enterprise architects', 'Business analysts', 'Requirements managers'], ['Strategy', 'Tactics', 'Motivation'],
      ['Stakeholder', 'Driver', 'Assessment', 'Goal', 'Principle', 'Requirement', 'Constraint', 'Outcome', 'Value', 'Meaning', ...G]),
    mk('am-strategy', AM, 'Strategy', 'The organisation’s intended direction: courses of action, capabilities, how value is delivered and what it should achieve.',
      ['Executives', 'Business managers', 'Enterprise architects', 'Business architects'], ['Developing strategy'],
      ['CourseOfAction', 'Capability', 'ValueStream', 'Resource', 'Outcome', ...G]),
    mk('am-capmap', AM, 'Capability map', 'What the organisation is able to do, and what it has to do it with.',
      ['Business managers', 'Enterprise architects', 'Business architects'], ['Strategy', 'Tactics', 'Motivation'],
      ['Outcome', 'Capability', 'Resource', ...G]),
    mk('am-valuestream', AM, 'Value stream', 'The steps that deliver value to someone and the capabilities each step needs.',
      ['Business managers', 'Enterprise architects', 'Business architects'], ['Strategy', 'Tactics', 'Motivation'],
      ['ValueStream', 'Capability', 'Outcome', 'Stakeholder', ...G]),
    mk('am-outcome', AM, 'Outcome realization', 'How capabilities and resources lead to the results the business wants.',
      ['Business managers', 'Enterprise architects', 'Business architects'], ['Business results'],
      ['Capability', 'ValueStream', 'Resource', 'Outcome', 'Value', 'Meaning', ...CORE]),
    mk('am-resource', AM, 'Resource map', 'Which resources support which capabilities, and which work is changing them.',
      ['Business managers', 'Enterprise architects', 'Business architects'], ['Strategy', 'Tactics', 'Motivation'],
      ['Resource', 'Capability', 'WorkPackage', ...G]),
    mk('am-project', AM, 'Project', 'What the change work delivers and who is involved, set against the goals behind it.',
      ['Operations managers', 'Enterprise architects', 'Employees', 'Shareholders'], ['Architecture vision', 'Policies', 'Motivation'],
      ['Goal', 'Outcome', 'WorkPackage', 'ImplementationEvent', 'Deliverable', 'BusinessActor', 'BusinessRole', ...G]),
    mk('am-migration', AM, 'Migration', 'The states the architecture passes through over time and what separates them.',
      ['Enterprise architects', 'Process architects', 'Application architects', 'Infrastructure architects', 'Domain architects', 'Employees', 'Shareholders'], ['History of the models'],
      ['Plateau', 'Gap', ...G]),
    mk('am-implmig', AM, 'Implementation and migration', 'The change work, its deliverables and the states it moves the architecture between.',
      ['Operations managers', 'Enterprise architects', 'Employees', 'Shareholders'], ['Architecture vision', 'Policies', 'Motivation'],
      ['Goal', 'Requirement', 'Constraint', 'WorkPackage', 'ImplementationEvent', 'Deliverable', 'Plateau', 'Gap', 'BusinessActor', 'BusinessRole', 'Location', ...CORE])
  ];
  const BUILTIN_BY_ID = new Map(BUILTIN.map(v => [v.id, v]));

  /* ---------------- normalisers: whatever is read from a file becomes a well-formed record ---------------- */
  const normStakeholder = (o, mkid = ids) => ({ id: str(o.id || mkid(), 40), name: str(o.name || 'Stakeholder', 80), role: str(o.role, 120), note: str(o.note, 1000) });
  const normConcern = (o, mkid = ids) => ({ id: str(o.id || mkid(), 40), name: str(o.name || 'Concern', 120), note: str(o.note, 1000), stakeholders: list(o.stakeholders) });
  const normViewpoint = (o, mkid = ids) => ({
    id: str(o.id || mkid(), 40), name: str(o.name || 'Viewpoint', 80), desc: str(o.desc, 2000), stakeholders: list(o.stakeholders), concerns: list(o.concerns),
    technique: TECH.includes(o.technique) ? o.technique : 'diagram', elements: list(o.elements), types: list(o.types), domains: list(o.domains), guidance: str(o.guidance, 2000)
  });
  const normView = (o, mkid = ids) => ({ id: str(o.id || mkid(), 40), name: str(o.name || 'View', 80), viewpoint: str(o.viewpoint, 40), concerns: list(o.concerns), filter: str(o.filter, 40), note: str(o.note, 1000) });

  /* ---------------- reading a model ---------------- */
  const part = (m, k) => Array.isArray(m && m[k]) ? m[k] : [];
  const viewpointById = (model, id) => BUILTIN_BY_ID.get(id) || part(model, 'viewpoints').find(v => v.id === id) || null;
  const allViewpoints = model => [...BUILTIN, ...part(model, 'viewpoints')];

  /* Does an entry belong in a view made from this viewpoint?  typeById: Map of category id -> category. EA: ea.js. */
  function inScope(vp, entry, typeById, EA) {
    if (!vp) return true;
    const hasKinds = (vp.elements && vp.elements.length) || (vp.types && vp.types.length);
    if (vp.domains && vp.domains.length && !vp.domains.includes(entry.domain || '_none')) return false;
    if (!hasKinds) return true;
    if (vp.types && vp.types.includes(entry.type)) return true;
    if (vp.elements && vp.elements.length && EA) { const el = EA.elOf(entry, typeById); if (el && vp.elements.includes(el)) return true; }
    return false;
  }
  /* an entry the viewpoint cannot place because it has no ArchiMate element and no matching category (used for the "not placed" count) */
  const unplaced = (vp, entry, typeById, EA) => !!(vp && vp.elements && vp.elements.length && EA && !EA.elOf(entry, typeById) && !(vp.types || []).includes(entry.type));

  /* ---------------- coverage ----------------
     A concern is covered when at least one view lists it. A stakeholder is served when at least one of their concerns is covered. */
  function coverage(model) {
    const st = part(model, 'stakeholders'), co = part(model, 'concerns'), vi = part(model, 'views'), vps = part(model, 'viewpoints');
    const viewsOf = new Map(co.map(c => [c.id, []]));
    for (const v of vi) for (const c of v.concerns || []) if (viewsOf.has(c)) viewsOf.get(c).push(v.id);
    const concerns = co.map(c => ({ id: c.id, name: c.name, stakeholders: (c.stakeholders || []).filter(s => st.some(x => x.id === s)), views: viewsOf.get(c.id) }));
    const byStake = new Map(st.map(s => [s.id, { id: s.id, name: s.name, concerns: [], covered: 0 }]));
    for (const c of concerns) for (const s of c.stakeholders) { const r = byStake.get(s); r.concerns.push(c.id); if (c.views.length) r.covered++; }
    const usedVp = new Set(vi.map(v => v.viewpoint));
    return {
      concerns, uncovered: concerns.filter(c => !c.views.length), covered: concerns.filter(c => c.views.length),
      noStakeholder: concerns.filter(c => !c.stakeholders.length),
      stakeholders: [...byStake.values()], stakeholdersNoConcern: [...byStake.values()].filter(s => !s.concerns.length),
      stakeholdersUnserved: [...byStake.values()].filter(s => s.concerns.length && !s.covered),
      viewsNoConcern: vi.filter(v => !(v.concerns || []).length),
      viewsMissingViewpoint: vi.filter(v => !viewpointById(model, v.viewpoint)),
      viewpointsUnused: vps.filter(v => !usedVp.has(v.id))
    };
  }

  /* ---------------- seeding the registry from a built-in viewpoint ----------------
     Adds the viewpoint's stakeholder and concern names to the registry (skipping names already there, ignoring case) and returns the
     ids of its concerns so a view can point at them. Changes the two arrays it is given. */
  function seed(vp, stakeholders, concerns, mkid = ids) {
    const sid = new Map(stakeholders.map(s => [s.name.toLowerCase(), s.id])), cid = new Map(concerns.map(c => [c.name.toLowerCase(), c]));
    const sIds = [];
    for (const n of vp.stakeholders || []) {
      let id = sid.get(n.toLowerCase());
      if (!id) { const s = normStakeholder({ name: n }, mkid); stakeholders.push(s); sid.set(n.toLowerCase(), s.id); id = s.id; }
      sIds.push(id);
    }
    const out = [];
    for (const n of vp.concerns || []) {
      let c = cid.get(n.toLowerCase());
      if (!c) { c = normConcern({ name: n, stakeholders: sIds }, mkid); concerns.push(c); cid.set(n.toLowerCase(), c); }
      else for (const s of sIds) if (!c.stakeholders.includes(s)) c.stakeholders.push(s);
      out.push(c.id);
    }
    return out;
  }

  const api = { BUILTIN, BUILTIN_BY_ID, TECH, normStakeholder, normConcern, normViewpoint, normView, viewpointById, allViewpoints, inScope, unplaced, coverage, seed, ids };
  if (typeof module === 'object' && module.exports) module.exports = api; else g.ARCH = api;
})(typeof window !== 'undefined' ? window : globalThis);
