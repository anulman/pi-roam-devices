# Devices

`anulman.devices` is a standalone Pi Roam plugin. It counts attached browser profiles in **one session**. A profile is not a physical machine, speaker or account. It cannot play audio, route messages, grant access or execute commands.

## Constellation

- [Music](https://github.com/anulman/pi-roam-music#getting-started) — start here for setup, your library and the queue.
- [Audio](https://github.com/anulman/pi-roam-audio) — runs the browser player. Its adapter contract is the architecture reference.
- [Voice](https://github.com/anulman/pi-roam-voice) — sends speech as chat messages and reads replies aloud.
- [Devices](https://github.com/anulman/pi-roam-devices) — counts connected browser profiles and helps match a request to its page.
- [PlugDebug](https://github.com/anulman/pi-roam-plug-debug) — collects short event timelines on request for compatible plugins.

In Pi Roam’s Docs tools, read the installed READMEs by name: `anulman.music`, `anulman.audio`, `badlogic.voice`, `anulman.devices`, `anulman.debug`. The links above point to current guides, not install pins.

## Do I need Devices?

Not to play from the music note or grant a personal library to a chat. For [Music’s same-page chat controls](https://github.com/anulman/pi-roam-music#getting-started), use Devices **and** a host with both submission hooks. Disconnecting stops that route, not library access. Revoke library access in Music separately.

## Install

In Pi Roam 1.12.0, choose **Plugins → Add plugin** and enter `https://github.com/anulman/pi-roam-devices@e3d1ae42e9cd94b381cbd621c9a03d87efeeb290` for the public Music recipe. Use matched, freshly loaded pages and workers. This is an [MIT](LICENSE) plugin.

The npm source expression for this release line is `npm:pi-roam-devices@^0.1.1`. Check release availability before using it instead of Git. Install only one copy. Pi checks for updates; installation is manual.

Stock Pi supports the pane and directory. The origin checks and receipt tools require a host with generic submission hooks. Read the privacy limits below before enabling: participants can learn presence counts, and chat arguments may persist.

## Try it in a disposable Pi

1. In a coding session open **Add a view (+) → Devices** or run **Open Devices** from the command menu. Registration starts when the session frame mounts, not when the pane opens. Check the connection status and use **Search** with a blank name to see your connected profiles and opaque IDs.
2. Open a second tab in the same profile and session. Count yourself: still one. A second isolated browser profile signed in as the same Pi person adds one. Give this profile a nickname, e.g. `Studio iMac`; search `my iMac`, `iPhone` or part of an ID. Two matches means two candidates, not an automatic choice. A blank nickname restores the local default. Edit each profile from that profile.
3. As a different authorized session reader, enter the first person's Pi **person ID** in Count. Only a number comes back. Search still lists only your own devices. Absent, unauthorized target and unknown person all count as zero. The plugin has no participant enumeration operation.
4. Disconnect this profile across its tabs; check the count again. Reconnect explicitly. Close the last tab and refresh the count in another profile. Counts and lists are snapshots, not subscriptions.

## Answers and authority

- `Directory` in `plugin.ts` is a per-tab server RPC, admitted live by the person's `SessionAccess` Read tick. Only authenticated people with a sign-in; no worker or server calls. Per-call identity comes from Chord, not the declared label, device ID, session creator or model. A participant may ask `count({personId})` about a target. `mine({query})` has **no owner argument**. The server never sends another person's labels or device IDs to this caller. No shared directory state, broadcasts, durable plugin tables or grants.
- Both reads use current admitted Chord references, matching session and Pi person. Distinct lowercase UUIDv4 profile IDs count once, independent of sign-in count. Attach and detach also bind the calling incarnation, sign-in and tab. The server issues a separate, ephemeral random reference per live registration. The newest heartbeat wins if tab labels disagree. A new reference cannot inherit an old lease. Reference identity is a tested property of this host pin; check again on upgrade.
- The browser renews every 20 s. Releasing a hold, detected link loss or ACL revocation takes the reference out; a missed heartbeat expires at 75 s. Suspended/background tabs can disappear until renewal; offline links and other tabs processing storage events may lag. The server weakly associates lease data with the hold: expired data cannot answer, but memory may remain until replacement/release and garbage collection. Queries scan current holds rather than maintaining a second access index. Server restart drops leases; connected pages reattach. Worker restart drops origin evidence, never reconstructed from history.
- A local, random, **nonsecret** registration ID, nickname and disconnect preference persist under a per-session/per-person localStorage key. Web Locks serialize creation across tabs. No cross-profile tab fallback when locks, UUIDs or storage are unavailable: the pane reports the problem. Use a secure browser context with working storage; clearing the relevant `anulman.devices:1:` key resets that profile, including opt-out. Other same-origin code or someone sharing that browser storage can read it. Separate OS/browser profiles for separate people. Clearing storage, private browsing, storage partitioning and different browsers may split one computer into several profiles. A client can also lie about its own name or ID. Counts are of registrations, not attested hardware.
- Only coarse allow-listed platform/browser descriptions leave the page, not raw user-agent text. `MacIntel` and `Intel Mac OS X` do **not** establish Intel hardware. Explicit ARM signals may yield `Apple Silicon Mac`; common Safari reports yield `Mac · Safari`. Desktop-mode iPads can look like Macs. Set a nickname for certainty. No extra hints request, network hostname, device enumeration or fingerprint.

## Request-scoped use

On the [host candidate](#reproduce) the **main agent** has `devices_count({personId?})` (default: authenticated sender; number or `unavailable`) and `devices_match({deviceId})` (text `true` or `false` only). No action tool. A device ID is never returned by the plugin to the model. **Arguments, user text, model output and tool answers are shared and may persist.** Do not ask for private IDs in chat. Use match only with an ID the person has already chosen to disclose. Do not expose a private list even in a session currently read by just one person; it could be shared later. Counts can reveal presence to participants. Use Disconnect or omit the plugin if that is undesirable.

A trusted worker plugin can depend on `anulman.devices` and use the `Origin` v1 token in `contract.worker.ts` (share the declaration and `plugin.ts` at the same pin). Example inside its tool, with the real worker runtime, tool API and context:

```ts
const devices = runtime.host.usableRegistry(Origin)?.value;
const n = await devices?.count(api, context); // optional Pi person ID as third argument
const candidates = await devices?.mine(api, context, "my iMac") ?? [];
if (candidates.length === 1) {
  const here = await devices?.matches(api, context, candidates[0].deviceId) ?? false;
  // Keep candidates and identity private. No authorization follows from here.
}
```

A consumer handling “do this on my iMac” can supply the phrase from a typed or transcribed request. Nothing here parses speech or performs “this”. Keep candidates inside trusted code: never in tool results, prompts, logs, durable entries or shared UI. Empty query lists all; full ID before literal name, normalized name (optional “my”), substring, then ordered subsequence. Each tier returns **all** its matches. No private evidence or no matches gives `[]`. Never pick a first tie. `matches` compares **only** an exact supplied ID with this input's live registration; missing, malformed, wrong sender, disconnected, mismatched and ambiguous origins all return false.

The web facet contributes only an ephemeral reference via `SendProvenance`, never profile data. `SubmissionAccepted` associates that untrusted value with a fresh stored input's authenticated sender/sign-in, conversation, session and submission within its specific Harness. The worker checks the running tool slot and exactly one contributing `LiveDoc.run.inputs` record before and after RPC. No chat writes, old transcripts, agent-only turns or mixed batches. The server restricts verification to that session's worker, rechecks the sender's Send tick and requires the exact live sender/sign-in reference for private reads and match. Receipts are memory-only, newest 256 per Harness for at most a five-minute timer window. Long turns or queues can lose evidence. Count needs a current receipt and rights, but not continued attachment of the sender.

`SendProvenance` has no session argument. Multi-frame ambiguity, sends before attachment (including the first handoff into a new session), missing hooks, browser storage failures and expired registrations can suppress answers. Retry from a single connected session frame. Only hosts mounting the transcript session commands support this UI. **Advisory only:** the host authenticates the sender but does not attest a physical device or provide the sending incarnation on acceptance. A modified client can replay a known live reference within the same sign-in. Trusted installed code is not isolated. Never use this for security decisions.

## Reproduce

Standalone original source, no copied host implementation. Host: MIT Earendil Pi Roam 1.12.0, `apps/roam` from https://github.com/earendil-works/pi at `145f6b3a1f9239e82e587ad60a17290227ae1b55` (no submodules). Retain upstream LICENSE, third-party notices and package licenses with any host redistribution. No host distributed here. The `1.12.0` peer alone **does not** supply receipts. Full target: local three-topic generic candidate `99e11e36ac5232161295496135567bbc17003a0e`, tree `12086c37a5b02e98c4f21f5054e5b9f76c3fbcf6` (`scope.diff` SHA-256 `41f706be3984375457fba8e8ae7fed19415de4a0f16353d9c3f5ab6e4ae8e68c`). Use its verified, already-built replay with matching workspace dependencies, not a live installation. No further core changes. Stock can run the pane and directory but lacks receipt tools; worker registry queries fail closed. Type-check against the candidate. Use matched web/worker builds for the host contract.

```sh
git clone https://github.com/anulman/pi-roam-devices.git devices
cd devices
git checkout --detach FULL_COMMIT_SHA
./verify.sh /path/to/built-host-repository
```

The script tests a clean clone of **committed HEAD**, uses the host workspace's pinned modules via a disposable parent link, and prints the trial directory. No network install. Tested with Node 26.15.1 and host TypeScript 7.1.1-rc, React 19.3.0. The Pi testing API starts only a disposable local test server with a faux provider, synthetic participants and two sessions. The independent QA fixture additionally drives Chromium and a trusted consumer. Do not load test fixtures in a real Pi. Removal: omit this plugin and its consumers, restart the disposable environment and optionally clear its scoped browser keys. No core rollback needed for plugin removal.

### Optional registration guard (incremental v0.1.1)

For a trusted page consumer, `Attachment` in `contract.web.ts` v1 exposes only `current(session, person)`. It returns nothing when uncertain, otherwise a frozen `{attachment, valid}` handle. Keep the handle on that document, send only its nonsecret ephemeral `attachment` UUID alongside your own private send attribution, and call `Origin.matches(api, context, {attachment})` in your worker immediately before dispatch. This checks the exact receipt reference and live registration rather than enumerating profiles. **Also** validate your own authenticated document, grant, user intent and state; check the original handle's `valid()` immediately before applying locally. Never serialize handles into history or model data. The agent tool still accepts only a profile ID string. Same-sign-in replay limitations above still apply.

A handle expires by its original lease deadline even if renewed. Mount changes, failure, disconnect, nickname edit and reattachment can invalidate a pending action; retry from the active frame. Each local preference change stores a new random revision so a same-origin tab can see a disconnect/reconnect before its storage event arrives. `valid()` synchronously checks the one stored row and avoids a network trip; storage may briefly block or fail. This is a local observation, not an atomic check with server revocation. Use matched Devices facets in a fresh environment (internal Verification contract v2); no host changes.
