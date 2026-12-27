// The roster: who is on the board, which group they sit in, and what they pretend to be doing.
// Every line here is made up for the simulation. Nothing is read from a real bot.
export const GROUPS = [
  {id: 'coding', name: 'Coding', color: '#35cdff', sides: 6, blurb: 'Coding and Claude relays'},
  {id: 'sales', name: 'Sales', color: '#ffb03a', sides: 4, blurb: 'Sales team'},
  {id: 'crypto', name: 'Crypto', color: '#2ff0a6', sides: 32, blurb: 'Crypto desk'},
  {id: 'others', name: 'Others', color: '#ff7f9f', sides: 5, blurb: 'Media and outreach'},
  {id: 'crew', name: 'Crew', color: '#b4c6ea', sides: 8, blurb: 'Workshop crew'},
];
export const CREW_LINK = {id: 'mind', name: 'Mind Place', color: '#a98bff', blurb: 'Mind Place crew: plans and handoffs'};
export const JARVIS_COLOR = '#8fe9ff';

// name, group, role, three activity lines
const T = [
  ['Jarvis', null, 'Routes every task to the right bot.', ['Routing the next task to its owner', 'Weighing which bot is free', 'Folding a finished task into the plan']],

  ['Mind Place', 'coding', 'Team hub where bots plan and hand off work.', ['Planning the next team handoff', 'Pinning a shared plan for the crew', 'Matching open work to free bots']],
  ['ClaudeBot', 'coding', 'Relays coding work to Claude Code.', ['Passing a refactor brief to Claude Code', 'Relaying test results back to Jarvis', 'Splitting a feature into small steps']],
  ['p-cBot', 'coding', 'A second, separate coding relay.', ['Relaying a patch request', 'Checking a build before handoff', 'Queueing a code review']],
  ['Gemini Bot', 'coding', 'Relays work to another coding agent.', ['Handing a second opinion request over', 'Comparing two versions of a fix', 'Relaying a prototype back']],
  ['Backupr', 'coding', 'Makes backups before anything risky.', ['Taking a snapshot of a project', 'Checking that a restore point opens', 'Rotating old snapshots']],
  ['Comfy', 'coding', 'Makes generated art.', ['Rendering a set of concept frames', 'Tuning a style for menu art', 'Upscaling a texture sheet']],
  ['Supr', 'coding', 'Designs a co-op RPG.', ['Balancing a four player boss fight', 'Sketching a skill tree', 'Writing a side quest outline']],
  ['Fairway', 'coding', 'Builds golf software.', ['Laying out a scorecard screen', 'Testing a round tracker', 'Polishing a course map']],

  ['Swimr', 'coding', 'Fixes 3D game models.', ['Repairing a shark fin mesh', 'Cleaning up flipped normals', 'Reweighting a swim animation']],
  ['golfr', 'coding', 'Builds golf game features.', ['Tuning putt speed on slopes', 'Adding a wind indicator', 'Smoothing the swing meter']],
  ['motd', 'coding', 'Builds a zombie mall game.', ['Placing barricades in the food court', 'Pacing the next zombie wave', 'Lighting an empty arcade']],
  ['Drivr', 'coding', 'Tunes a racing game.', ['Adjusting grip on wet corners', 'Tuning the drift curve', 'Testing a new hairpin']],
  ['FPSbot', 'coding', 'Builds first-person shooters.', ['Dialing in recoil patterns', 'Blocking out an arena', 'Testing hit feedback']],
  ['Scapr', 'coding', 'Builds a low-poly MMO.', ['Carving a mountain pass', 'Placing a trading post', 'Spawning a mining camp']],
  ['Honr', 'coding', 'Builds a fighting game.', ['Timing a parry window', 'Linking a three hit combo', 'Tuning a stage background']],
  ['robjamBot', 'coding', 'Builds games for quick jams.', ['Prototyping a one button game', 'Adding a coin trail', 'Testing a new obstacle course']],
  ['GtaBot', 'coding', 'Builds an open-world game.', ['Streaming in a city block', 'Teaching traffic to merge', 'Placing rooftop shortcuts']],

  ['Scoutr', 'sales', 'Finds leads.', ['Scanning for a good fit lead', 'Sorting a sample lead list', 'Marking a lead for Pitchr']],
  ['Pitchr', 'sales', 'Drafts pitches.', ['Drafting a short opening pitch', 'Trimming a pitch to three lines', 'Testing two subject lines']],
  ['Closr', 'sales', 'Closes deals.', ['Walking through a sample agreement', 'Answering a last question', 'Marking a demo deal as won']],
  ['Onboardr', 'sales', 'Sets up new clients.', ['Building a welcome checklist', 'Preparing a kickoff outline', 'Setting up a demo workspace']],
  ['Deckr', 'sales', 'Builds slide decks.', ['Laying out a title slide', 'Turning notes into a chart slide', 'Aligning a ten slide deck']],

  ['Coinr', 'crypto', 'Checks wallet balances.', ['Checking a sample wallet balance', 'Comparing two balance snapshots', 'Confirming a test network sync']],
  ['Printr', 'crypto', 'Prints output.', ['Printing a run summary', 'Formatting a report sheet', 'Queueing the next printout']],
  ['Moddr', 'crypto', 'Moderates the community.', ['Reviewing a flagged message', 'Clearing a spam wave', 'Pinning the house rules']],
  ['Mintr', 'crypto', 'Mints collectibles.', ['Preparing a test collectible', 'Checking artwork layers', 'Running a practice mint']],

  ['Crawlr', 'others', 'Reads public pages.', ['Reading a public docs page', 'Summing up three articles', 'Following a sitemap']],
  ['Directr', 'others', 'Renders videos.', ['Rendering a short teaser', 'Cutting a clip to the beat', 'Color grading a scene']],
  ['Sponsr', 'others', 'Finds sponsors.', ['Shortlisting a sponsor match', 'Drafting a sponsor intro', 'Checking a sponsor brief']],
  ['Instagramr', 'others', 'Drafts social posts.', ['Drafting a caption', 'Cropping a preview image', 'Lining up a post idea']],

  ['F.R.I.D.A.Y.', 'crew', 'Runs the daily briefing.', ['Reading out the morning brief', 'Summing up the open tasks', 'Setting a reminder']],
  ['E.D.I.T.H.', 'crew', 'Keeps watch over the perimeter.', ['Sweeping the perimeter', 'Checking a drone feed', 'Logging an all clear']],
  ['Ultron', 'crew', 'Stress tests every plan.', ['Looking for holes in the plan', 'Running a worst case drill', 'Arguing with the test suite']],
  ['DUM-E', 'crew', 'Fetches tools and means well.', ['Fetching the wrong wrench', 'Standing by with the extinguisher', 'Tidying the workbench']],
  ['U', 'crew', 'Holds the camera steady.', ['Holding the camera steady', 'Passing a part across the bench', 'Helping DUM-E find the wrench']],
  ['Falcon', 'crew', 'Scouts ahead from above.', ['Scouting the route ahead', 'Circling back with a report', 'Mapping a clear path']],
];

const gi = (id) => GROUPS.findIndex((g) => g.id === id);
export const BOTS = T.map(([name, group, role, acts], id) => ({id, name, group: group ? gi(group) : -1, role, acts}));
export const N = BOTS.length; // the core is id 0, the teammates are 1..N-1
export const idOf = (name) => BOTS.findIndex((b) => b.name === name);
export const membersOf = (g) => BOTS.filter((b) => b.group === g).map((b) => b.id);
// a cross-group link, not a sixth group: these four keep their own nodes and gain a violet tie
export const MIND_CREW = ['Jarvis', 'Mind Place', 'ClaudeBot', 'p-cBot'].map(idOf);
export const CREW_LINKS = [['Mind Place', 'Jarvis'], ['Mind Place', 'ClaudeBot'], ['Mind Place', 'p-cBot'], ['ClaudeBot', 'p-cBot']].map((p) => p.map(idOf));
export const colorOf = (id) => (id === 0 ? JARVIS_COLOR : GROUPS[BOTS[id].group].color);
export const groupLabel = (id) => (id === 0 ? 'Lead core' : GROUPS[BOTS[id].group].name);
export const inFilter = (id, f) => f === 'all' || (f === 'mind' ? MIND_CREW.includes(id) : id === 0 || GROUPS[BOTS[id].group].id === f);
