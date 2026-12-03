# Affinity linked text: evidence and limits

2026-12-03. Question: how should text survive linking, unlinking, resizing, frame/page deletion and page reordering? This is official-documentation research and static shipped-artifact REA. A native linked-story fixture was attempted but not completed; its behavior is not claimed as observed.

## Documented behavior

| Source | What it establishes | Boundary |
| --- | --- | --- |
| [Linking text frames — current Affinity Help](https://www.affinity.studio/help/text-linking-text-frames/) | Frames form a sequence on one page or across pages. Text can be added before or after linking. Continuation-page fields update when linked-frame page numbers change. | The retrieved current page exposes operation headings but not the detailed platform accordion instructions for deletion/unlinking. It does not settle what page reordering does to story order. |
| [Flowing text through frames — current Help](https://www.affinity.studio/help/text-flowing-text/) | Overset text remains stored, initially hidden; frame flow controls signal overflow. AutoFlow can add pages/frames once to accommodate text. Later edits may overflow again; empty generated pages remain until removed. AutoFlow does not fill existing frames. | Documentation, not execution of the installed build. |
| [Fitting frame text — current Help](https://www.affinity.studio/help/text-fitting-frame-text/) | Enlarging a frame can reflow unchanged-size type; scaling the type is a distinct action. Changing font size and linking another frame are alternative ways to resolve overflow. | Exact metrics, edge cases and fonts require controlled native tests. |
| [Preflight — current Help](https://www.affinity.studio/help/sharing-preflight/) | Live/on-demand checks can identify overflowing text frames. Profile settings determine severity and whether export is interrupted. | This is not evidence that every output operation always blocks on overset. |
| [Linking text frames — Publisher 2 Help](https://affinity.help/publisher2/en-US.lproj/pages/Text/linkingTextFrames.html) | Removing a middle frame keeps predecessor/successor linked and text in the remaining story. Breaking a populated chain leaves following text in the upstream frame, potentially overset. | Version-2 documentation, not fresh evidence of Affinity 3.3.3 runtime behavior. Do not silently promote it to a current observation. |

A visual order of frames on a page and their explicit story sequence are different questions. Current documentation establishes a sequence and continuation labels, not an automatic reading-order rewrite after page moves. Inkflo must choose and test its own policy.

## Observed shipped metadata and calls

Installed package: `Canva.Affinity_3.3.3.5004_x64__8a0j1tnjnt4a4`, App directory under `C:/Program Files/WindowsApps`.

| Artifact | SHA-256 | MVID |
| --- | --- | --- |
| `Serif.Affinity.dll` | `85a65ce5053e0c6757252e3632e535c21a1a32a5876e39b1847485d0017f5a72` | `3df9b830-eb91-484c-92a5-50e196a2ec88` |
| `Serif.Interop.Persona.dll` | `101405026e98085054f175647381d0c78d627a0e8f04d6d0571fdf58321bdc83` | `987ad3ca-d48f-4b04-88ff-ee5ee98e1710` |

The UI inspection selected `TextFramePage`, `PreflightPage` and `PreflightStatusIndicator`. The interop inspection selected `TextFrameDataSource`, `PreflightPageDataSource` and `PreflightStatusDataSource`. Coverage is complete for those exact selections, not the entire application.

- UI `TextFramePage` constructs a `TextFrameDataSource` and assigns it as its view model. This establishes the binding surface; its constructor does not expose the text-flow engine.
- `PreflightStatusIndicator.Button_Click` calls `IUserInterfaceService.TogglePreflightPage` at IL offset 10. Clicking the status indicator has a distinct panel-navigation handler.
- UI `PreflightPage.EditProfile_Click` calls `PanelService.ShowPreflightProfileManager` at IL offset 17.
- Interop `PreflightPageDataSource` exposes Results, profiles, trigger/sort state, and separate Locate, Fix and Check Now handlers.
- `OnLocateResult` enqueues a document command at IL offset 381. `OnCheckNowCommand` constructs a `PreflightCheckDocumentCommand` at 104 and enqueues at 190. `OnFixResult` consults `CanFix`, marks `PendingFix`, queues a command and constructs a subsequent preflight check. These call sites support separate inspect/navigate/fix/check actions; the native target bodies and exact UI outcomes were not executed or resolved here.

No proprietary algorithm, artwork or implementation code is copied into Inkflo. Named native calls are static declarations, not runtime proof of text preservation or layout equivalence.

## REA ledger

| Record | Evidence ID |
| --- | --- |
| UI selected-types parent | `ev_df2f7572e3b1ab48777df1c2dd9ae1faeff43589350b3186473c1c99101360c9` |
| UI methods view | `ev_3ca30bc6535bead752d33e9f9ba42da29e59921f47e229a389f07e12933e5026` |
| UI call edges view | `ev_41653f1fd9951bdc0fb88a8c72406b673ca043c7de184b773b888e117f14c0d7` |
| Interop successful selected-types parent | `ev_becf8d4e626b5fe229dcfa594d54fa3b85724124053b5eaf213d397996f16f3b` |
| Interop methods view | `ev_1c70c3eba99433bb3afa87ada74985ed08fd4b941e4005d2a889d6212947172f` |
| Interop complete call-edge view | `ev_a1f05ea81e388520c5fb28359962d5f9a977aa3faf98b05f6e2d0cd48c48fa88` |
| Interop literal strings view | `ev_4fc02f9bbad1eaefb81c93e2d044acce66a976bedd39cf6cea282daf0a8f0408` |

The first interop attempt exceeded the 64 MiB metadata representation allowance. The retry explicitly used a 256 MiB allowance and completed the three-type selection (57 methods, 843 call edges). The failed attempt does not support absence claims. An earlier template-study bundle was imported to reuse its type inventory; those imported records in this checkpoint do not count as fresh linked-text observations. A declaring-types-filtered call-edge view selected target declaring types; the report instead uses the complete 843-edge view and caller selection for the handler claims above.

Local checkpoint: `.rea-work/text-flow-contract/affinity/evidence.json`. REA reset checkpointed 19 records and no active native engine.

## Native attempt and remaining questions

The computer-use skill's keyboard action reached Affinity's new-document chooser. Enter did not produce a fixture document; attempting to double-click a returned preset was rejected because the point belonged to a blank-title owned window rather than the target root window. No text fixture was created or saved, and no link/unlink, deletion, reflow or native save/reopen test completed. The boundary is retained in the local evidence README.

Still open: current-version populated-frame merge separators, unlink details, page-reorder semantics, multi-column continuation, style changes, native undo, Unicode boundary handling, and cross-application exports. The [Inkflo contract](text-flow-contract.md) labels its decisions separately rather than filling these gaps with claims about Affinity.
