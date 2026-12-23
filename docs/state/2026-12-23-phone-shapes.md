# Quiet Wing tabs and the Living Atlas on a phone

Branch `fix/phone-shapes`. On a phone the Quiet Wing's eight tabs were equally wide, so two broke inside a
word: "Compan-ions", "Challeng-es". Each tab is now as wide as its label asks. The Living Atlas squeezed its
2:1 scene into 310 px of height, which made the moon an egg; below 689 px of width the scene is now 45% of
the window's width high.

`test_quiet_wing_tabs_keep_whole_words_and_the_atlas_its_shape_on_phones` in `tests/browser_mobile_qa.py`
fails at 320 and 390 px on the version before. Verified in Chromium with simulated viewports. Not verified:
a physical phone, Safari, Firefox.
