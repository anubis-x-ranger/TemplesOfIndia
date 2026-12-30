# Capture guide: scanning a temple with your phone

A phone and an afternoon are enough for a small temple or shrine. The method is photogrammetry:
software finds the same points in many overlapping photos and builds a 3D model from them.

## 1. Before you go: permission

- **Ask first** at any temple in worship: the trust, committee or priest. Get a written yes if you can, and say
  that the model will be published under CC BY 4.0, which lets anyone reuse it, including commercially.
- **Protected monuments (ASI):** tripods, drones, and commercial or professional photography need prior written
  permission ([visitor guidelines](https://asikolkata.in/visitor-guidelines/)). Requests go through ASI's SAHMAT portal.
  The rules we found do not mention 3D scanning, so apply before scanning. State monuments have their own rules.
- **No drone** without that permission and compliance with the DGCA drone rules.
- **No inner sanctum** unless the temple authority explicitly allows it. Never photograph a deity where it is not allowed.
- Do not touch, climb, chalk or move anything. Avoid photographing people.

## 2. Pick a good subject and time

- Start small: a shrine under about 8 m tall that you can walk all the way around.
- **Overcast sky is best.** Otherwise shoot in open shade or soon after sunrise. Hard shadows get baked into
  the model and spoil the viewer's own lighting.
- Avoid rain, wet stone and crowds.

## 3. Camera settings

- Use the main lens (1×), not ultra-wide or zoom. Turn off portrait mode, filters and flash.
- Lock focus and exposure if your phone allows it. Keep the same orientation throughout a ring.
- Shoot at full resolution. Delete blurred photos, but never crop or edit the rest.

## 4. How to walk it

Aim for 70–80% overlap: move about half a step, take a photo, repeat.

| Pass | Camera | For |
|---|---|---|
| Ring 1 | Chest height, level | Walls |
| Ring 2 | Raised overhead, tilted down | Ledges and the tops of mouldings |
| Ring 3 | Crouched, tilted up | Plinth and undersides |
| Ring 4 | Far enough back to see the whole building | Roof or tower, and tying the rings together |
| Details | 0.5–1 m away, approached gradually | Carvings, doorways, niches |

Every surface should appear in at least three photos. A small shrine usually needs 200–500 photos;
a larger temple, 800 or more. Do not jump from far to close: add photos in between.

## 5. Record these

- Two measurements with a tape, such as doorway width and plinth height, with a photo of each. These set the scale.
- Which way the entrance faces (phone compass), and the GPS location. These let the sun fall from the right side.
- Temple name, village, date of capture, your name as you want to be credited, and who gave permission.

## 6. Processing

| Software | Cost | Needs |
|---|---|---|
| RealityScan (desktop) | Free for individuals and small organisations; check current terms | Windows PC with an NVIDIA GPU |
| Meshroom | Free, open source | PC with an NVIDIA GPU for full quality |
| Agisoft Metashape Standard | Paid | Any recent PC |
| Phone scanning apps | Free tiers vary | Check that the terms let you publish under CC BY 4.0 |

Delete the sky fringes and stray ground, then export **glTF/GLB** or OBJ with textures.
**Keep the original photos**: better software can rebuild a better model later.

## 7. Send it in

Open an issue on this repository with the details from section 5 and a link to the photos or model.
Do not commit large files to git. By sending them you confirm that you took the photos, had permission,
and license the result under CC BY 4.0.
