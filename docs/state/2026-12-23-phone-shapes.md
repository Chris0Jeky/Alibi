# Quiet Wing tabs and the Living Atlas on a phone

Branch `fix/phone-shapes`. On a phone the Quiet Wing's eight tabs were equally wide, so two broke inside a
word: "Compan-ions", "Challeng-es". Each tab is now as wide as its label asks. Should they not fit, as with
very large text, the bar scrolls and the tab in use is brought into sight. The Living Atlas drew its 2:1
scene in other shapes, which made the moon an egg: upright on a phone, lying down around 700 px. It now
keeps the shape at every width until it is 510 px high.

`test_quiet_wing_tabs_keep_whole_words_and_the_atlas_its_shape_on_phones` in `tests/browser_mobile_qa.py`
fails at 320 and 390 px on the version before. Verified in Chromium with simulated viewports. Not verified:
a physical phone, Safari, Firefox.
