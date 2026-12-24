# The castle evening: paintings, work in progress

Nothing here is wired into the game yet. These are the scripts that painted the first study.

- Models: Z-Image Turbo for new paintings, FLUX.2 Klein 4B for edits, its outpaint LoRA for the
  sides. Prompts and seeds are in `painting/`. The LoRA's licence is not checked yet: check it
  before any picture made with it is published.
- `STUDIO_WORKFLOWS` must name the `workflows/api` folder of the local asset studio; ComfyUI
  listens on 127.0.0.1:8188. Paths under `G:/castle-art` hold the pictures.
- Order: `a4.py` (seed 45, the centre), `o1.py` (right side, seed 1), `o3.py` (left side, seed 8;
  also the tower room and the country outside), `m1.py` (joins them), `e1.py` (cat, fire, window
  and door variants of the joined picture).
