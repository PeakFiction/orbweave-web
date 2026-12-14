'use strict';
/* =====================================================================
   ORBWEAVE documentation: the text of every chapter.
   Pure data. docs.js shows it inside the app (? button, Help menu, Settings);
   tools/build-docs.js turns the same text into docs/documentation.html.
   Every statement here describes what the app does; when the app changes, change it here.
   ===================================================================== */
const DOCS_GROUPS=[
  ['start','Start here'],
  ['classic','Classic mode'],
  ['enterprise','Enterprise mode'],
  ['files','Files and safety'],
  ['ref','Reference']
];
const DOCS=[
/* ===================================================== START HERE ===================================================== */
{id:'welcome',group:'start',mode:'both',title:'What Orbweave is',html:`
<p>Orbweave is a tool for mapping things and how they connect, here as a web application for a team. You sign in with an account an administrator made for you. Maps are stored as <b>workspaces</b> on the organisation’s own server space, and what you may do depends on your <b>role</b>: viewers look, editors propose changes, admins approve them, and the owner has no limits. There is no AI and no analytics, and the page may only talk to its own server.</p>
<p>It has two modes. You choose one when you create a workspace, and can switch later:</p>
<ul>
<li><b>Classic</b> is the original Orbweave: a free-floating map of anything you want to understand (people, ideas, projects, courses, tools, terms, tasks), where you define your own categories and your own connection words.</li>
<li><b>Enterprise</b> is for application and enterprise architecture. It draws the same data as a readable diagram of boxes inside boxes, in <b>ArchiMate 3.2</b> terms with <b>TOGAF</b> tags, checks your connections against the ArchiMate rules, and reads and writes the standard ArchiMate exchange file.</li>
</ul>
<p>Both modes share the same building blocks: <b>entries</b> (the things), <b>categories</b> (what kind of thing), <b>connections</b> (how things relate), <b>filters</b> (saved ways of narrowing the map) and <b>details</b> (extra fields you define). If you know one mode, you know most of the other.</p>
<div class="tip">New here? Take the tutorial for your mode (Settings → Tutorial &amp; help, or the buttons on the start screen). Each is about two to three minutes, runs on a practice model, and never touches a workspace.</div>`},

{id:'modes',group:'start',mode:'both',title:'Classic or Enterprise',html:`
<p>When an admin chooses <b>Create a workspace…</b>, Orbweave asks which mode to start in and shows a small live preview of each. The choice is stored <b>in the workspace</b>, so it always reopens the way it was made.</p>
<table class="dt"><thead><tr><th></th><th>Classic</th><th>Enterprise</th></tr></thead><tbody>
<tr><td>A new workspace starts with</td><td>nothing: no categories, no connection types except the built-in “is related to”</td><td>seven categories (Capability, Business Process, Group, Application, Application Service, Data Object, Platform) and connection types (is part of, realizes, serves, accesses, triggers, sends data to, is associated with), all mapped to ArchiMate</td></tr>
<tr><td>The map</td><td>free-floating shapes and lines that you can drag</td><td>a diagram: boxes inside boxes, cards, labelled lines (with a Free toggle for the floating map)</td></tr>
<tr><td>Top bar</td><td>Map, Index</td><td>Map, Layers, Index</td></tr>
<tr><td>Index tabs</td><td>Entries, Connections</td><td>Entries, Connections, Model check, Matrix</td></tr>
<tr><td>Connections</td><td>any words you like</td><td>can be checked against the ArchiMate relationship table; flagged or, in strict mode, refused</td></tr>
<tr><td>Extra entry fields</td><td>the standard ones and your own</td><td>plus ArchiMate element type, owner, TOGAF state and ADM phase</td></tr>
<tr><td>Import and export</td><td>CSV, PNG picture</td><td>the same, plus the ArchiMate Model Exchange File (XML)</td></tr>
<tr><td>Tutorial</td><td>Classic tutorial</td><td>Enterprise tutorial</td></tr>
</tbody></table>
<h3>Switching later</h3>
<p>Open <b>Settings → Enterprise</b> and tick <b>Turn on Enterprise mode for this workspace</b>. (Editors’ changes to settings go through review like any other change.) If none of your categories is mapped yet, Orbweave suggests an ArchiMate element for each one from its name, and you check them in the table below. Untick the box to go back to the free map. Your entries, connections, categories and positions stay either way; turning the mode off only hides what is specific to Enterprise.</p>
<p>A Classic workspace does not become a good diagram on its own. The diagram nests things using “is part of” style connections, so a workspace with none of those shows one tidy box per category until you add them (see <a href="#" data-doc="ent-diagram">Reading the diagram</a>).</p>`},

{id:'quickstart',group:'start',mode:'both',title:'The first five minutes',html:`
<h3>Classic</h3>
<ol>
<li>Open a workspace, or (admins) create one and choose <b>Classic</b>.</li>
<li>Type a name in the bar at the bottom and press <b>Enter</b>. The first time, Orbweave asks you to create a category (Person, Task, Idea… your choice).</li>
<li>Add a few more. Write one entry’s name inside another’s description: they connect on their own.</li>
<li>Open an entry, press the pencil, and use <b>Add a connection: read it as a sentence</b> to connect on purpose.</li>
<li>Click a category on the left to hide or show it; click a line to see what it says.</li>
</ol>
<h3>Enterprise</h3>
<ol>
<li>Open a workspace, or (admins) create one and choose <b>Enterprise</b>.</li>
<li>Type a name (for example <i>Sales Systems</i>) and pick the category <b>Group</b>. Add an application, pick <b>Application</b>.</li>
<li>Select the group and press <b>Add inside this</b> for each application that belongs to it. The diagram draws the box and puts the cards inside.</li>
<li>Select an application, press the pencil, and connect it to another with <b>sends data to</b>. Select a card to see its lines; click a line to open it.</li>
<li>Open <b>Index → Model check</b> to see anything ArchiMate would not allow.</li>
</ol>
<div class="tip">Nothing needs saving: admins’ changes are saved by themselves, a moment after each change. Editors’ changes are sent for review by themselves; the bar at the bottom of the screen says where they stand.</div>`},

/* ===================================================== CLASSIC ===================================================== */
{id:'map',group:'classic',mode:'classic',title:'The map',html:`
<p>Every shape on the map is an <b>entry</b>; every line is a <b>connection</b>. A shape’s colour and form come from its category. Its size grows with how many connections it has and with its importance.</p>
<table class="dt"><thead><tr><th>To…</th><th>Do this</th></tr></thead><tbody>
<tr><td>Move around</td><td>drag the background</td></tr>
<tr><td>Zoom</td><td>scroll</td></tr>
<tr><td>Move a shape</td><td>drag it; its position is saved in the workspace</td></tr>
<tr><td>Open an entry</td><td>click it; the panel on the right shows everything about it</td></tr>
<tr><td>Add an entry</td><td>double-click empty space, or type in the bar at the bottom</td></tr>
<tr><td>Show everything</td><td>press <kbd>F</kbd> or the fit button</td></tr>
<tr><td>Go back or forward through what you opened</td><td><kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>Alt</kbd>+<kbd>→</kbd>, or the arrow buttons</td></tr>
<tr><td>Let go of a selection</td><td><kbd>Esc</kbd></td></tr>
</tbody></table>
<p>On the left, the list of categories shows how many entries each has; click one to hide or show it. Below it are your <b>filters</b> and the list of connection types, where you can switch types off to simplify the picture.</p>`},

{id:'entries',group:'classic',mode:'both',title:'Entries',html:`
<p>An entry is one thing: a person, a task, an application, an idea. Click it to read it; press the pencil (or <kbd>E</kbd>) to edit; the star (or <kbd>S</kbd>) marks a favourite. These are its fields:</p>
<table class="dt"><thead><tr><th>Field</th><th>What it is for</th></tr></thead><tbody>
<tr><td>Name or abbreviation</td><td>what you call it. Also what other entries’ descriptions match on</td></tr>
<tr><td>Full name / what it stands for</td><td>the long form of an abbreviation. Matches like the name does</td></tr>
<tr><td>Other names</td><td>nicknames and alternative spellings. Match like the name</td></tr>
<tr><td>One-line summary</td><td>shown in lists and search results</td></tr>
<tr><td>What is it?</td><td>the description. Names written inside it become links to those entries</td></tr>
<tr><td>Type</td><td>its category</td></tr>
<tr><td>Status</td><td>a choice from a list you can edit (starts with Idea, To do, In progress, Done, On hold, Active, Archived)</td></tr>
<tr><td>How sure are you?</td><td>how confident you are in what you wrote; the Index can filter “Not sure yet”</td></tr>
<tr><td>Importance</td><td>Normal, Medium, High or Top priority. Bigger shapes for higher</td></tr>
<tr><td>Privacy label</td><td>a choice from a list you can edit (starts with Public, Shared with a few people, Private, Confidential). It is a label for you, it does not encrypt anything</td></tr>
<tr><td>Where / Contact / Where did you learn this?</td><td>place, person to ask, and source</td></tr>
<tr><td>Last reviewed</td><td>a date. Enterprise mode uses it to flag overdue reviews</td></tr>
<tr><td>Tags</td><td>free words. Search them with <code>#tag</code></td></tr>
<tr><td>Links</td><td>web pages, files or folders. Web and mail links open in your default app</td></tr>
<tr><td>Picture</td><td>not available in the web edition yet</td></tr>
<tr><td>Your own fields</td><td>every category can have extra fields (see Categories)</td></tr>
</tbody></table>
<p>In Enterprise mode an entry also has an <b>Architecture</b> section: ArchiMate element type, owner, TOGAF state and ADM phase (see <a href="#" data-doc="ent-togaf">TOGAF tags</a>).</p>`},

{id:'connections',group:'classic',mode:'both',title:'Connections',html:`
<p>A connection joins two entries and says how. There are three ways to make one.</p>
<h3>1. They connect on their own</h3>
<p>When a description or summary contains another entry’s name, nickname or full name, the two link automatically; so do older entries that already mention a new one. Rules worth knowing:</p>
<ul>
<li>Names must be at least two characters, and match whole words, ignoring upper and lower case.</li>
<li><b>Short all-caps names</b> (up to five letters, like UX or CPU) only match when written in capitals, so “ux” in a sentence does not link.</li>
<li>For very common words, tick <b>Only link when written as @name</b> on that entry. Then only <code>@name</code> links.</li>
<li>Typing <b>@</b> in a description offers a list of entries to pick from.</li>
</ul>
<h3>2. On purpose, as a sentence</h3>
<p>Open an entry, press the pencil and find <b>Add a connection: read it as a sentence</b>: <i>Maya</i> [works with] [who or what?]. Choose the words in the middle, then search for the other entry, or type a new name to create it. The list also has <b>Make a new connection type…</b>. Nothing needs typing except plain words.</p>
<h3>3. From the entry’s list</h3>
<p><b>Open as a list</b> (in an entry’s panel) shows all its connections in one place and lets you edit them in place; see <a href="#" data-doc="ent-list">All connections as a list</a>. It works in both modes.</p>
<h3>Connection types</h3>
<p>Defined in <b>Settings → Connections</b>. A type either reads <b>one way</b> (teaches / is taught by) or <b>the same both ways</b> (works with). The preview shows how it reads from each end. Tick <b>something moves along it</b> to track what moves; that adds moving dots on the map and the “Where it leads” buttons (see <a href="#" data-doc="trace">Follow what moves</a>).</p>
<h3>Details on a connection</h3>
<p>Every connection type has its own list of details to fill in. A field is one of: short text, long text, number, date, a choice from a list, or another entry. A “feeds data to” type might record what moves, how often, the communication type, what it goes through, the data format and requirements. Add, rename, reorder and remove fields in Settings → Connections; the presets save typing. Details show on the connection, in the Index and in the CSV export.</p>
<h3>Clicking a line</h3>
<p>Click any line to open the connection itself: both ends, the type, every detail and a note, all editable on the spot. The type can be changed there too.</p>
<h3>Reversing a connection</h3>
<p>Made it the wrong way round? One click flips it, so “A sends data to B” becomes “B sends data to A”, and nothing else changes: the type, every detail and the note stay as they were. There are three places to click:</p>
<ul>
<li><b>⇄ Reverse direction</b> in the connection panel, under the two ends;</li>
<li>the <b>⇄</b> button on a row in an entry’s connection list, and in the pair view;</li>
<li>the <b>direction arrow</b> on a row in the all-connections list.</li>
</ul>
<p>A type that reads the same both ways (works with) has no direction, so there is nothing to reverse. If the other entry already has the same type of connection back, Orbweave refuses rather than create a duplicate. In Enterprise mode, a reversal ArchiMate does not allow is refused in strict mode and allowed with a warning otherwise. <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> undoes it.</p>`},

{id:'categories',group:'classic',mode:'both',title:'Categories',html:`
<p>A category says what kind of thing an entry is. Classic files start with none: you make the ones you need in <b>Settings → Categories</b>, or when the bar first asks. Each category has:</p>
<ul>
<li>a <b>name</b>, a <b>colour</b> (twelve to choose from) and a <b>shape</b> (circle, square, diamond, hexagon, triangle, star or octagon);</li>
<li>its own <b>extra fields</b>, from the same kinds as connection details (for example a Person might have Role and Email, a Project a Deadline);</li>
<li>quick-start suggestions (Person, Group, Project, Task, Idea, Document, and more) you can add in one click.</li>
</ul>
<p>In Enterprise mode a category also sits inside one <b>domain</b> (<a href="#" data-doc="ent-domains">Domains</a>), and entries do not need a category at all. Deleting a category moves its entries to another category; Orbweave asks first, and refuses if it is your only category and has entries. The same page edits the two shared lists, <b>Status</b> and <b>Privacy label</b>: add, reorder, sort, delete or reset them. Choice fields everywhere open a searchable list, and you can add a new choice straight from the dropdown.</p>
<div class="tip">Settings changes are not saved until you press <b>Save changes</b> at the bottom. <b>Revert changes</b> puts everything back as it was when you opened Settings, and closing with unsaved changes asks first.</div>`},

{id:'filters',group:'classic',mode:'both',title:'Filters',html:`
<p>A filter is a saved way of narrowing the map: which categories, connection types and entries to show. There are two built in, <b>Everything</b> and <b>Starred only</b>. Yours appear under them on the left of the map.</p>
<ul>
<li>Press the <b>＋</b> next to Filters to save whatever you have filtered right now (categories hidden, connection types switched off, and so on).</li>
<li><b>Settings → Filters</b> lets you build, rename and edit filters.</li>
<li>In Enterprise mode, Orbweave also keeps one filter per ArchiMate layer (“Application layer only” and so on) once at least two layers are in use.</li>
</ul>
<div class="tip">Filters used to be called “Views”. In architecture work a <b>view</b> is something more specific, see <i>Stakeholders, viewpoints and views</i>. Your saved filters were not changed.</div>`},

{id:'viewpoints',group:'classic',mode:'both',title:'Stakeholders, viewpoints and views',html:`
<p>This follows the way TOGAF and ArchiMate (both from The Open Group) describe architecture work, which in turn follows the standard ISO/IEC/IEEE 42010. The chain is:</p>
<p><b>stakeholder</b> → has <b>concerns</b> → a <b>viewpoint</b> says how to look at them → a <b>view</b> applies that viewpoint to your workspace.</p>
<ul>
<li><b>Stakeholder</b>: someone who needs something from the architecture (a security officer, a project manager, an operations team).</li>
<li><b>Concern</b>: something a stakeholder cares about (cost, security, the risk of a change, who is responsible).</li>
<li><b>Viewpoint</b>: a reusable recipe. It says which things to show for a kind of stakeholder, and it is not tied to your data. Orbweave has <b>33 built in</b> (8 named in TOGAF 9.1’s recommended views, 25 from ArchiMate 3.2’s examples), written in its own words, and you can make your own or copy a built-in one and change it.</li>
<li><b>View</b>: a viewpoint applied to this workspace, for chosen concerns. Pick one from the <b>View</b> bar at the top of the map or the Index; the map and the Index then show only what the viewpoint is about. You can also combine it with a filter.</li>
</ul>
<h3>Where it is</h3>
<ul>
<li><b>Settings → Viewpoints</b> has four pages: Stakeholders & concerns, Viewpoints, Views and Coverage. Press <b>Viewpoints and views…</b> under Filters on the left of the map to get there.</li>
<li>The built-in viewpoints are about ArchiMate elements, so they appear when Enterprise mode is on and your entries have an ArchiMate element (through their category, or set on the entry). Your own viewpoints can instead pick plain categories and work in both modes.</li>
<li>Connections are shown when both ends are in the view.</li>
</ul>
<h3>Coverage</h3>
<p>The Coverage page, also an Index tab, lists the <b>concerns with no view</b>: things someone cares about that nothing in the workspace answers yet. A concern counts as answered when at least one view lists it. It also lists stakeholders with no concerns, concerns nobody has claimed, and views that answer nothing.</p>
<h3>Limits</h3>
<ul>
<li>A view is a saved scope (a viewpoint plus the concerns it answers). Positions and layout are not saved per view: the diagram lays itself out.</li>
<li>Viewpoints choose entries, not connection types. A viewpoint’s element list is a reading of what that viewpoint is about; ArchiMate itself describes its example viewpoints as informative, and TOGAF does not name ArchiMate elements for its views.</li>
<li>Matrices (which things connect to which) and a rulebook of your own for allowed connections are not part of this yet.</li>
<li>Files saved by the desktop app that predate this open normally. A desktop copy of Orbweave ignores and drops this information if it saves the file.</li>
</ul>`},

{id:'trace',group:'classic',mode:'both',title:'Follow what moves',html:`
<p>Connection types ticked <b>something moves along it</b> show moving dots. With an entry open:</p>
<ul>
<li><b>Where it leads</b> follows those connections forward, along the whole chain.</li>
<li><b>Where it comes from</b> follows them backward.</li>
<li><b>Path to…</b> finds the shortest chain of connections between this entry and any other you pick, along any connection type.</li>
</ul>
<p>The result lights up on the map. <kbd>Esc</kbd> clears it. In Enterprise mode the same buttons work on the diagram.</p>`},

{id:'search',group:'classic',mode:'both',title:'Search and the command bar',html:`
<p>The bar at the bottom both <b>finds</b> and <b>adds</b>. Press <kbd>/</kbd> or <kbd>Ctrl/⌘</kbd>+<kbd>K</kbd> to jump into it.</p>
<table class="dt"><thead><tr><th>Type</th><th>Result</th></tr></thead><tbody>
<tr><td>a few letters</td><td>entries that match, best first: name, other names and full name rank highest, then tags, summary, description, your own fields, Where and Contact</td></tr>
<tr><td><code>#tag</code></td><td>only entries with that tag (several tags: all must match)</td></tr>
<tr><td><code>type:person</code></td><td>only that category (the start of its name is enough)</td></tr>
<tr><td><code>status:done</code></td><td>only entries whose status contains that word</td></tr>
</tbody></table>
<p>Filters combine with words: <code>type:app status:active payment</code>. <kbd>↑</kbd>/<kbd>↓</kbd> choose, <kbd>Enter</kbd> opens, <kbd>Shift</kbd>+<kbd>Enter</kbd> creates a new entry with what you typed, <kbd>Esc</kbd> clears. Everything that matches is highlighted on the map while you type.</p>`},

{id:'index',group:'classic',mode:'both',title:'The Index',html:`
<p>Press <kbd>I</kbd> or choose <b>Index</b> at the top for a table of everything. It has two tabs: <b>Entries</b> and <b>Connections</b> (Enterprise adds Model check and Matrix). On the Entries tab, click a column heading to sort, click a row to open it, and use the pills to filter:</p>
<ul><li>All, Starred, <b>Not sure yet</b>, <b>No connections</b>, <b>No description</b>, <b>Edited this week</b>.</li></ul>
<p><b>Export CSV</b> writes what the tab shows. The Connections tab lists every connection with its details and note.</p>`},

/* ===================================================== ENTERPRISE ===================================================== */
{id:'ent-overview',group:'enterprise',mode:'enterprise',title:'Enterprise mode in one page',html:`
<p>Enterprise mode adds an ArchiMate layer on top of the ordinary map. You tell Orbweave once which ArchiMate <b>element</b> each category is (Application → Application Component) and which ArchiMate <b>relationship</b> each connection type is (sends data to → Flow). From then on:</p>
<ul>
<li>the map becomes a <b>diagram</b>: things that are part of something are drawn inside it (<a href="#" data-doc="ent-diagram">Reading the diagram</a>);</li>
<li>every connection is <b>checked</b> against the ArchiMate relationship table; ones it does not allow are flagged, or refused in strict mode (<a href="#" data-doc="ent-check">Model check</a>);</li>
<li>lines use ArchiMate <b>notation</b> (dashed with an arrowhead for flow, solid for triggering, and so on);</li>
<li>every entry sits in one of four <b>domains</b>: Business, Application, Data, Technology (<a href="#" data-doc="ent-domains">Domains</a>);</li>
<li>you get <b>Layers</b>, a <b>Matrix</b>, governance flags (owner, lifecycle, review dates) and TOGAF tags;</li>
<li>you can <b>export and import</b> the standard ArchiMate Model Exchange File (<a href="#" data-doc="ent-exchange">Exchange file</a>).</li>
</ul>
<p>Nothing here needs code. The mapping is two tables in <b>Settings → Enterprise</b> (<a href="#" data-doc="ent-mapping">Mapping</a>), and you can add your own categories and connection types in the same place.</p>
<p>The ArchiMate relationship rules come from the open-source Archi project (MIT licence, see NOTICE.txt in the app folder). “ArchiMate” and “TOGAF” are registered trademarks of The Open Group; Orbweave is not affiliated with or endorsed by them, and its TOGAF tags are a convenience for sorting your own model, not an official mapping.</p>`},

{id:'ent-domains',group:'enterprise',mode:'enterprise',title:'Domains',html:`
<p>Every entry in Enterprise mode belongs to exactly one of four <b>domains</b>: <b>Business</b>, <b>Application</b>, <b>Data</b> and <b>Technology</b>. They are the four architecture domains of TOGAF. A domain sits <i>above</i> a category: the domain says which part of the architecture an entry belongs to, the category says what kind of thing it is inside it. Domains exist only in Enterprise mode; a Classic file has none.</p>
<h3>Where a domain comes from</h3>
<ul>
<li>Pick it when you create an entry. The first time Orbweave asks; after that new entries start in the same domain, and you can change it in the editor (the <b>Domain</b> row at the top).</li>
<li>A category can be tied to a domain in <b>Settings → Enterprise</b> (or on the category itself). Entries created in it take that domain. If you leave it open, the category follows its ArchiMate element: Capability and Business Process are Business, Application Component is Application, Data Object is Data, Node and Device are Technology. A Grouping has no domain of its own.</li>
<li>Files from before domains, and ArchiMate files you import, are filled in the same way. Whatever cannot be worked out is flagged <b>No domain</b> in the Model check, with a button that fills in every gap it can.</li>
</ul>
<h3>No category</h3>
<p>An entry may have a domain and no category. It shows in the diagram under “<i>Domain</i> · No category”, in the sidebar under <b>No category</b>, and as “—” in the Index. Deleting a category leaves its entries without one and keeps their domain.</p>
<h3>Filtering</h3>
<ul>
<li>The <b>Domains</b> chips at the top of the sidebar hide and show a whole domain, with counts.</li>
<li>Four built-in filters, <b>Business domain</b>, <b>Application domain</b>, <b>Data domain</b> and <b>Technology domain</b>, show one domain only. Your own filters can hide domains too (<b>Settings → Filters</b>).</li>
<li>The sidebar groups categories under their domain. The Index has a domain pill row and a Domain column, and Layers can group by domain.</li>
<li>In search, <code>domain:data</code> finds every entry in the Data domain.</li>
</ul>
<p>The domain is saved in the workspace and travels in the exchange file as an Orbweave property.</p>`},

{id:'ent-diagram',group:'enterprise',mode:'enterprise',title:'Reading the diagram',html:`
<p>With Enterprise mode on, <b>Map</b> shows a diagram. Under the Map tab, the small bar has <b>Diagram</b>, <b>Free</b> and a <b>Links</b> toggle.</p>
<h3>Boxes and cards</h3>
<ul>
<li>A <b>card</b> is an entry with nothing inside it: its name and its ArchiMate icon.</li>
<li>A <b>box</b> with a title tab is an entry that has other entries <b>part of</b> it. Boxes nest as deep as your model does.</li>
<li>What is “part of” what comes from connections mapped to <b>Aggregation</b> or <b>Composition</b>. Enterprise files start with one such type, “is part of” (whole to part, stored reversed, so you write <i>Cart Service</i> is part of <i>Storefront</i>).</li>
<li>Entries that are not part of anything are collected into one box per category.</li>
<li>Nothing floats and nothing needs dragging: the layout is computed. Zoom in to read card text; at low zoom the box titles stay readable.</li>
</ul>
<h3>Lines</h3>
<ul>
<li>With nothing selected, the big boxes are joined by a few dashed lines, each with a <b>count</b> (the strongest ones, up to 28). <b>Click a line or its number</b> to see every real connection behind it, listed in the panel and lit up on the map.</li>
<li><b>Select a card</b> (or a box) and everything else dims; its own connections are drawn in ArchiMate notation with labels. Click any line to open that connection.</li>
<li>A line that runs off the screen ends in a <b>tag</b> naming the entry at the other end. Click the tag to go there.</li>
<li>Labels are placed on the line where they cover no card, and left out where there is no room; the panel lists everything regardless.</li>
<li>The <b>Links</b> toggle switches between “only what I select” and every connection drawn faintly at once.</li>
</ul>
<h3>Adding and editing</h3>
<p>Use the bar at the bottom, or select a box and press <b>Add inside this</b>, which creates the entry already part of it. You cannot drag cards in the diagram: to move one, change what it is part of. Double-clicking empty space shows a hint saying so.</p>
<h3>Diagram or Free</h3>
<p><b>Free</b> is the floating map. The positions you gave things there are kept in the workspace, whichever filter or view you are in.</p>
<h3>If it looks flat</h3>
<p>Everything in one row of boxes per category means nothing is “part of” anything yet. Map a connection type to Aggregation or Composition (usually “is part of”) and connect things with it.</p>`},

{id:'ent-mapping',group:'enterprise',mode:'enterprise',title:'Mapping to ArchiMate',html:`
<p><b>Settings → Enterprise</b> holds everything ArchiMate-specific.</p>
<h3>Category → ArchiMate element</h3>
<p>Each category gets an element type from a drop-down (Application Component, Business Process, Node, Data Object and the rest of the ArchiMate 3.2 element list, grouped by layer). Every entry in the category inherits it; one entry can override it in its own Architecture section. Buttons:</p>
<ul><li><b>Suggest from category names</b> guesses an element for unmapped categories from their names;</li>
<li><b>Colour mapped categories by layer</b> gives categories the layer colour and the matching shape (and the tick box above does this each time you pick an element);</li>
<li>the chips of ArchiMate elements further down the page create a category for any element you do not have yet.</li></ul>
<h3>Connection type → ArchiMate relationship</h3>
<p>Each connection type maps to one of: Composition, Aggregation, Assignment, Realization, Serving, Access, Influence, Triggering, Flow, Specialization, Association. <b>Direction matters:</b> ArchiMate relationships run from source to target and are checked that way. Tick <b>reversed</b> when your wording reads the other way: with “is part of”, ArchiMate puts the whole first, so the type is mapped to Aggregation and marked reversed. The last column shows how many of its connections are allowed. <b>Add the standard ArchiMate connection types</b> creates the usual ones in one click.</p>
<h3>The other settings</h3>
<ul>
<li><b>Strict</b>: refuse to create a connection ArchiMate does not allow. Without it, the connection is created and flagged.</li>
<li><b>Review is overdue after</b> (days): how old “Last reviewed” may be before an entry is flagged. Default 365.</li>
<li><b>Add lifecycle suggestions to Status</b>: adds common lifecycle words to the Status list.</li>
</ul>`},

{id:'ent-list',group:'enterprise',mode:'both',title:'All connections as a list',html:`
<p>Open any entry and press <b>Open as a list</b> (also “Open all connections as a list” while editing). The panel widens and shows every connection of that entry as a row:</p>
<ul>
<li>a direction arrow, a drop-down with the <b>relationship</b> (change it right there), and the <b>other entry</b> with its category;</li>
<li>every <b>detail</b> field of that connection type, and a <b>note</b>, all editable in place;</li>
<li>a gear (open the connection on its own) and a ✕ (remove it).</li>
</ul>
<p>At the top: a <b>filter</b> box (matches names, categories and details) and three sort orders, <b>Order added</b> (default), <b>A to Z</b> and <b>By relationship</b>. At the bottom, the <b>add bar</b>: choose how, type or pick the other entry, press <b>Enter</b>. <b>New connections always land at the bottom</b> of the list, highlighted, and the list does not jump. <b>Back</b> returns to the entry.</p>
<p>Connections made before the order was recorded have no time stamp and keep their stored order.</p>`},

{id:'ent-check',group:'enterprise',mode:'enterprise',title:'Model check and governance',html:`
<p><b>Index → Model check</b> (also the “not allowed” link in the top-left counts) summarises the model:</p>
<ul>
<li>how many entries have an ArchiMate type, and how many connections are allowed;</li>
<li>entries per layer;</li>
<li><b>Not mapped yet</b>: categories and connection types without a mapping;</li>
<li><b>Connections ArchiMate does not allow</b>, grouped by relationship and the element types at each end, with what <i>would</i> be allowed. <b>Change all</b> moves each connection in the group to the allowed relationship you pick (Association is the default). It keeps each note and records what the connection used to be. <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> undoes it. You can also download the list as CSV;</li>
<li><b>Governance</b> filters: No owner, No lifecycle status, Never reviewed, Review overdue. Click one to see those entries in the Index. Entries whose status says retired or archived are left out of these checks.</li>
</ul>
<p>The check looks at the two element types and the direction. It tells you whether a connection is <i>allowed</i>, not whether it is <i>right</i>.</p>`},

{id:'ent-layers',group:'enterprise',mode:'enterprise',title:'Layers and the Matrix',html:`
<h3>Layers</h3>
<p>The <b>Layers</b> tab lists the model by ArchiMate layer (Strategy, Business, Application, Technology, Physical, Motivation, Implementation &amp; Migration), as cards in clusters. You can group the clusters by what each thing is <b>part of</b>, by <b>category</b>, or not at all; search; and hide retired entries. The <b>＋</b> on a cluster adds a new entry in place (inside that group when it is grouped by parent). Cards with a connection ArchiMate does not allow carry a warning mark. Click a card to open it.</p>
<h3>Matrix</h3>
<p><b>Index → Matrix</b> shows who connects to whom as a grid. Pick the element type for the rows and for the columns, optionally one relationship, and optionally only rows and columns that have a connection. Read across: the row entry is the ArchiMate source. Each filled cell shows the relationship in short form (Ag aggregation, S serving, F flow, R realization, Ac access, T triggering and so on); hover a cell to see the exact connections, and click a row or column name to open that entry. Cells with a connection ArchiMate does not allow are marked. A filter box narrows long matrices; at most the first 120 rows and columns are shown.</p>`},

{id:'ent-togaf',group:'enterprise',mode:'enterprise',title:'TOGAF tags and lifecycle',html:`
<p>In an entry’s <b>Architecture</b> section:</p>
<ul>
<li><b>ArchiMate element type</b>: same as the category by default, or an override for this entry. The line under it shows the ArchiMate layer and the TOGAF <b>domain</b> that follows from the element (Business, Application, Data, Technology and so on).</li>
<li><b>Owner</b>: a person or unit.</li>
<li><b>TOGAF state</b>: Baseline (as-is), Transition or Target (to-be).</li>
<li><b>TOGAF ADM phase</b>: Preliminary, A to H, or Requirements Management. Phases that usually fit the element type are marked “(suggested)”.</li>
</ul>
<p><b>Lifecycle</b> is the ordinary <b>Status</b> field, and the review date is <b>Last reviewed</b>, both under Details. These tags are suggestions for sorting and filtering your own model; they are not part of the ArchiMate standard and not an official TOGAF-to-ArchiMate mapping.</p>`},

{id:'ent-exchange',group:'enterprise',mode:'enterprise',title:'The ArchiMate exchange file',html:`
<p>Export and import use the Open Group’s <b>ArchiMate Model Exchange File Format</b>, plain XML that other ArchiMate tools can read. Find it under <b>Settings → Enterprise</b> or on the Entries tab of the Index.</p>
<h3>Export</h3>
<ul>
<li>Orbweave first tells you how many elements and relationships will be written.</li>
<li>Entries <b>without an ArchiMate type are left out</b>.</li>
<li>A connection ArchiMate does not allow is written as an <b>Association</b>, with the original relationship noted in a property. Connections that cannot be written at all are left out and listed.</li>
<li>Extra data (category name, lifecycle, owner, last reviewed, privacy label, TOGAF tags, and so on) is written as properties.</li>
<li><b>Diagrams are not included</b>, only the model. The file is <b>not encrypted</b>, even if your Orbweave file is.</li>
<li>The file is named after the workspace with a time stamp, and goes to your browser’s Downloads folder.</li>
</ul>
<h3>Import</h3>
<ul>
<li>Entries with the same identifier are <b>updated</b>; everything else is <b>added</b>. Nothing is deleted.</li>
<li>Diagrams in the file are ignored; only the model is read.</li>
<li>The whole import can be undone with <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd>.</li>
<li>Items it cannot read are skipped and counted.</li>
</ul>
<p>The Open Group’s XML schema is not bundled with the app. To validate an exported file yourself, download the schema from the Open Group and use any XML validator.</p>`},

{id:'roles',group:'files',mode:'both',title:'Accounts, roles and approvals',html:`
<h3>Accounts and sign-in</h3>
<p>Everyone has their own account, made with their email address. You get one in one of two ways: you open an <b>invitation link</b> that someone shared with you and choose a password, or the site owner creates the account and gives you a temporary password that you replace at your first sign-in. Nobody can sign up on their own, and no code is ever sent to your email or phone. Passwords need at least 12 characters.</p>
<p><b>Sign-in is the password plus a second step.</b> At your first sign-in you choose the second step: a <b>passkey</b> (fingerprint, face, screen lock or a security key) or an <b>authenticator app</b> (a 6-digit code from Google Authenticator, Microsoft Authenticator, 1Password and similar). You are also shown eight <b>recovery codes</b>; each works once if you lose your device. Under <b>Account and security</b> you can add or remove passkeys, turn the authenticator app on, <b>replace</b> it (if the old one is lost or was never connected: you get a new key to scan and new recovery codes, and the old app stops working) or remove it, and make new recovery codes. At least one second step must remain.</p><p><b>Staying signed in:</b> a browser that has signed in stays signed in for 30 days, so you are not asked for the password or the second step again on that browser. Changing or resetting your password, or removing a second step, signs you out on your other devices. <b>Forgot your password?</b> The site owner resets it (Owner page → Accounts → Reset password) and gives you a temporary one.</p>
<h3>Workspaces</h3>
<p>You can have several workspaces. Whoever creates one is its <b>superadmin</b>. Each workspace has its own people and its own roles, so you can be a superadmin in one, an editor in another and a viewer in a third. <b>Account → Workspaces…</b> switches between them.</p>
<table class="dt"><thead><tr><th>Level</th><th>Can</th></tr></thead><tbody>
<tr><td><b>Superadmin</b></td><td>everything in that workspace: edit directly, approve changes, invite people, change roles, make and edit roles, appoint and remove admins, rename it, restore earlier versions, <b>delete it</b>, or <b>hand it over</b> to someone who already has access (you then become an admin). A superadmin controls only the workspaces they made or were handed.</td></tr>
<tr><td><b>Admin</b></td><td>the same, except: cannot delete the workspace, cannot appoint or remove admins, and cannot change the superadmin or other admins.</td></tr>
<tr><td><b>Custom roles</b></td><td>made by a superadmin or admin, with any name. Each says which of these a person may do: add entries, edit entries and connections, delete entries, change categories, connection types, filters, viewpoints and settings, approve other people’s changes. A role is either <b>direct</b> (what it allows is saved at once) or <b>needs approval</b> (changes wait for an approver).</td></tr>
<tr><td><b>Editor</b></td><td>a ready-made role: may add, edit, delete and restructure, but every change <b>waits for approval</b> and appears for everyone only once approved.</td></tr>
<tr><td><b>Viewer</b></td><td>a ready-made role: opens the workspace and explores it, searches, exports. Cannot change anything.</td></tr>
<tr><td><b>Owner</b></td><td>the person running the site. Sees every account and every workspace and can do anything in them. Has an <b>Owner page</b>. The owner account cannot be deleted, and there is always at least one active owner.</td></tr>
</tbody></table>
<p>All of this is enforced by the server. Hiding a button in the page is only a convenience: a request the role does not allow is refused whatever the page does.</p>
<h3>Inviting people</h3>
<p>On the <b>Superadmin / Admin page → People</b>, enter an email address and choose what the person can do. Nobody is added without an email going to their own address.</p>
<ul>
<li><b>Editor, admin or a custom role</b> need an account. If the address already has one, the person is added at once. If not, the email leads them through making one and they join the workspace straight away.</li>
<li><b>View-only link</b> needs no account at all: the person gets a private link by email and can look but not change. Anyone holding the link can view, so you can switch each link off on the same page. Links last 90 days.</li>
<li>Invitations last 14 days and can be withdrawn before they are used.</li>
</ul>
<h3>If your changes need approval</h3>
<ul>
<li>Edit as usual. The status at the bottom-left says <b>Sent for review</b> and a bar shows what is waiting. Keep editing: the waiting request is updated, not duplicated.</li>
<li>If someone else changes the workspace meanwhile, your changes are carried onto the newest version. Anything that touches the same thing someone else changed is dropped, and you are told.</li>
<li>If an approver rejects your changes, you see the reason. Editing again sends a new request.</li>
<li>Until a change is approved, nobody else sees it, and an approver may approve only part of it.</li>
<li><b>Details</b> in the bar (or <b>Account → My changes…</b>) shows your request in plain words and as a small map, exactly as the approver will see it.</li>
</ul>
<h3>If you approve changes</h3>
<ul>
<li>A bar tells you when changes are waiting; <b>Account → Review changes</b> opens the list. A request shows a one-sentence summary, a card for every change in plain words (old value crossed out, new value in green), and a small map of the entries it touches. The map has three views: <b>Changes</b>, <b>Before</b> and <b>After</b>. Tick or untick cards to approve only part.</li>
<li>Parts that no longer fit the workspace (someone changed the same field, or deleted the entry) are shown and left unticked; the rest can still be approved.</li>
<li><b>Roles</b> (on the admin page) lets you create a role, rename it, and tick what it allows. A change applies to everyone who holds the role straight away.</li>
<li><b>Activity</b> and <b>Versions</b> list what happened in this workspace and let you restore an earlier version.</li>
</ul>
<h3>If you are the owner</h3>
<p>The <b>Owner page</b> has: an overview with whether invitation links can create accounts (by invitation only, or nobody) and how many workspaces each person may create; every <b>account</b> (reset a second step, which also removes their passkeys, or a password; disable; make or remove another owner; delete; add an account by hand); every <b>workspace</b> (open any of them); the <b>Outbox</b> (see below); and a site-wide <b>activity</b> log. If you lose every second step and your recovery codes, the setup key from the site’s settings lets you recover the owner account.</p>
<p><b>Outbox:</b> when no email service is connected, or sending fails, nothing is emailed. The invitation link waits on the Owner page for you to pass on by hand. No sign-in step needs email.</p>`},

{id:'files',group:'files',mode:'both',title:'Workspaces, saving and history',html:`
<ul>
<li><b>Workspaces.</b> A workspace is one map, stored on the server. The start screen lists them; <b>Account → Workspaces…</b> returns to the list. Anyone with an account can create workspaces (up to the limit the owner sets); admins rename them; only a superadmin or the owner deletes one.</li>
<li><b>It saves by itself</b> (for anyone whose changes do not need approval), a moment after each change. <kbd>Ctrl/⌘</kbd>+<kbd>S</kbd> forces it. The status button in the bottom-left shows what the app last did.</li>
<li><b>Everyone sees the newest version.</b> The page checks every few seconds and loads it. If you have unsaved edits when someone else saves, you choose: load theirs, or keep yours.</li>
<li><b>Version history.</b> Orbweave keeps recent versions (up to about thirty, thinned by time). <b>Admin page → Versions</b> lists them; restoring one makes it the newest version and keeps the one you replaced.</li>
<li><b>Size.</b> A workspace can be up to about 4.5 MB of data, which is many thousands of entries. <b>Pictures are not supported in the web edition yet</b>; pictures on entries are ignored.</li>
<li><b>Undo and redo:</b> <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> and <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> (or <kbd>Ctrl/⌘</kbd>+<kbd>Y</kbd>) in this page.</li>
<li><b>Settings are different:</b> changes in Settings wait for <b>Save changes</b> and can be reverted as a whole.</li>
</ul>`},

{id:'export',group:'files',mode:'both',title:'Exporting',html:`
<p>In <b>Settings → Workspace</b>:</p>
<ul>
<li><b>Workspace file (.orbweave)</b>: the whole workspace in Orbweave’s own file format, the one the desktop app saves and opens. It is not password protected, and pictures are not included (the web edition has none). <b>Import a .orbweave file…</b> (start screen, and here) turns such a file, from the desktop app or from this export, into a <b>new workspace</b> that you own; nothing existing is changed. Password-protected files must first be saved without a password in the desktop app.</li>
<li><b>Entries (.csv)</b>: one row per entry with all its fields (Enterprise adds ArchiMate columns).</li>
<li><b>Connections (.csv)</b>: one row per connection with its type, details and note.</li>
<li><b>Map as picture (.png)</b>: what the map shows right now.</li>
<li>Enterprise only: <b>Export ArchiMate XML</b>, see <a href="#" data-doc="ent-exchange">the exchange file</a>.</li>
</ul>
<p>Exports download to your browser’s Downloads folder, and are plain, unencrypted files. The same CSV export is on the Index. <b>Delete all entries…</b> (Danger zone) can be undone with <kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd> straight afterwards, or by an admin from Version history. The sample map’s entries are tagged <i>sample</i>; <b>Remove sample entries</b> clears just those.</p>`},

{id:'privacy',group:'files',mode:'both',title:'Privacy and security',html:`
<ul>
<li><b>Where the data is.</b> Workspaces, accounts and the activity log are stored in the organisation’s own hosting account. The page talks only to its own server (the content policy forbids every other connection). There is no analytics and no AI.</li>
<li><b>Accounts.</b> Passwords are stored only as salted scrypt hashes, never in readable form. Sessions use a signed cookie the page’s scripts cannot read, and are ended by a password change, a role change or disabling the account. Repeated wrong passwords lock the account and the address out for fifteen minutes.</li>
<li><b>Approval.</b> Editors cannot write to a workspace. Their changes are compared with the version they started from and stored as a request until an admin approves them.</li>
<li><b>Exports</b> are plain files with whatever the workspace holds. Treat them with the same care as the workspace.</li>
<li><b>The privacy label</b> on entries is only a label for people; it does not restrict or encrypt anything.</li>
</ul>`},

/* ===================================================== REFERENCE ===================================================== */
{id:'shortcuts',group:'ref',mode:'both',title:'Keyboard shortcuts',html:`
<table class="dt"><thead><tr><th>Keys</th><th>Does</th></tr></thead><tbody>
<tr><td><kbd>/</kbd> or <kbd>Ctrl/⌘</kbd>+<kbd>K</kbd></td><td>search or add</td></tr>
<tr><td><kbd>E</kbd></td><td>edit the open entry</td></tr>
<tr><td><kbd>S</kbd></td><td>star or unstar the open entry</td></tr>
<tr><td><kbd>F</kbd></td><td>fit everything on screen</td></tr>
<tr><td><kbd>I</kbd></td><td>switch between Map and Index</td></tr>
<tr><td><kbd>?</kbd></td><td>open this documentation</td></tr>
<tr><td><kbd>Ctrl/⌘</kbd>+<kbd>,</kbd></td><td>Settings</td></tr>
<tr><td><kbd>Ctrl/⌘</kbd>+<kbd>S</kbd></td><td>save now (it saves by itself anyway)</td></tr>
<tr><td><kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>→</kbd></td><td>back and forward through what you opened</td></tr>
<tr><td><kbd>Ctrl/⌘</kbd>+<kbd>Z</kbd>, <kbd>Ctrl/⌘</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>undo, redo</td></tr>
<tr><td><kbd>Esc</kbd></td><td>step out: clear a trace, stop editing, close the panel, close a dialog, leave a tutorial</td></tr>
<tr><td>In the bar: <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd> <kbd>Shift</kbd>+<kbd>Enter</kbd></td><td>choose, open, create new</td></tr>
</tbody></table>
<p>Single-letter keys do nothing while you are typing in a field.</p>`},

{id:'glossary',group:'ref',mode:'both',title:'Glossary',html:`
<table class="dt"><tbody>
<tr><td><b>Entry</b></td><td>one thing on the map.</td></tr>
<tr><td><b>Category</b></td><td>what kind of thing an entry is; sets its colour, shape and extra fields.</td></tr>
<tr><td><b>Connection</b></td><td>a link between two entries, with a type, details and a note.</td></tr>
<tr><td><b>Connection type</b></td><td>the words that join entries (“works with”, “sends data to”), with or without a direction.</td></tr>
<tr><td><b>Filter</b></td><td>a saved choice of what to show or hide.</td></tr>
<tr><td><b>Stakeholder</b></td><td>someone who needs something from the architecture.</td></tr>
<tr><td><b>Concern</b></td><td>something a stakeholder cares about.</td></tr>
<tr><td><b>Viewpoint</b></td><td>a reusable recipe for looking at the architecture for a kind of stakeholder: what to show and what to leave out.</td></tr>
<tr><td><b>View</b></td><td>a viewpoint applied to this workspace, answering chosen concerns.</td></tr>
<tr><td><b>Enterprise mode</b></td><td>the ArchiMate-aware mode of a file.</td></tr>
<tr><td><b>ArchiMate</b></td><td>an open standard language for describing enterprise architecture, maintained by The Open Group. Orbweave uses version ${'3.2'}.</td></tr>
<tr><td><b>Element</b></td><td>an ArchiMate building block (Application Component, Business Process, Node…).</td></tr>
<tr><td><b>Relationship</b></td><td>an ArchiMate way two elements relate (Aggregation, Serving, Flow…).</td></tr>
<tr><td><b>Layer</b></td><td>a group of ArchiMate elements: Strategy, Business, Application, Technology, Physical, Motivation, Implementation &amp; Migration.</td></tr>
<tr><td><b>TOGAF</b></td><td>The Open Group Architecture Framework; Orbweave offers its state and ADM phase as tags.</td></tr>
<tr><td><b>Aggregation / Composition</b></td><td>ArchiMate “is made of” relationships; they are what puts one entry inside another in the diagram.</td></tr>
</tbody></table>`},

{id:'faq',group:'ref',mode:'both',title:'Questions and troubleshooting',html:`
<h3>My old file still shows dots and lines.</h3>
<p>Files made before Enterprise mode existed open in Classic, which is the free map. Turn Enterprise mode on in Settings → Enterprise to get the diagram; see <a href="#" data-doc="modes">Classic or Enterprise</a>.</p>
<h3>Enterprise mode is on but everything sits in rows of boxes.</h3>
<p>Nothing is “part of” anything yet. Map a connection type to Aggregation or Composition and connect things with it; see <a href="#" data-doc="ent-diagram">Reading the diagram</a>.</p>
<h3>I can’t drag cards in the diagram.</h3>
<p>By design: the layout follows what is part of what. Switch to <b>Free</b> for the floating map.</p>
<h3>A connection is marked “not allowed”.</h3>
<p>ArchiMate does not allow that relationship between those two element types, in that direction. Check the direction (maybe tick <b>reversed</b>), change the relationship, or fix it in bulk in Index → Model check. If you only want a note that two things are related, Association is allowed between any two elements.</p>
<h3>An entry has no ArchiMate type.</h3>
<p>Its category is not mapped. Map it in Settings → Enterprise, or override on the entry in its Architecture section.</p>
<h3>Two entries link when I don’t want them to.</h3>
<p>The name is probably a common word. Tick <b>Only link when written as @name</b> on that entry.</p>
<h3>The tutorial did not appear.</h3>
<p>Each tutorial opens by itself only the first time you open a workspace in that mode. Replay either one from Settings → Tutorial &amp; help.</p>
<h3>I changed something and nobody else can see it.</h3>
<p>If you are an editor, that is how it works: your changes wait for an admin. The bar at the bottom of the screen says so. Admins’ changes are visible to everyone within a few seconds.</p>
<h3>“View only” appears when I edit.</h3>
<p>Your account is a viewer. Ask an administrator if you need to propose changes.</p>
<h3>Some of my changes disappeared after reloading.</h3>
<p>Someone changed the same thing while you worked, so your change could not be combined with theirs. You are told when this happens. Check the entry and make the change again.</p>
<h3>“Someone saved a newer version.”</h3>
<p>Another person saved while you had unsaved edits. Choose <b>Load the newest version</b> to take theirs, or <b>Keep mine</b> to save yours over it (an admin can undo that from Version history).</p>
<h3>I am signed out.</h3>
<p>Sessions last 12 hours, and end when your password, role or access is changed. Sign in again: edits you had not saved stay on the page and are saved once you are back.</p>
<h3>Where did my pictures go?</h3>
<p>The web edition does not support pictures on entries yet.</p>`}
];
if(typeof module!=='undefined'&&module.exports)module.exports={DOCS,DOCS_GROUPS};
