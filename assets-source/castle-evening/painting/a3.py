from comfy import *
from a2 import STY
import sys
CAT="an old ginger cat sleeps curled up"
P={
'A':f"Inside a castle study at dusk, seen from the chair at the writing desk. An enormous tall gothic window with stone mullions rises almost to the ceiling, set in a wall a metre thick, long heavy dark curtains drawn aside. Rain streams down the small leaded panes. Outside, storm cloud over a dark pine valley far below, and across a wet courtyard the black silhouette of a second castle tower, all its windows unlit. In the foreground, close, the dark oak desk with a drawer: an open leather case folder with loose blank sheets, a plain white cup of black coffee, a small brass lamp. On the right a stone fireplace with a low log fire throwing light over the floorboards, {CAT} on the rug before it. On the left in shadow an old arched oak door.",
'B':f"A small castle sitting room at night, seen from low down beside the hearth. On the left, very near, a massive stone hearth with a bright log fire; {CAT} on the rug in the firelight. Behind, a deep window alcove with a cushioned seat, folded wool blankets and one very tall narrow gothic window, rain streaming down the glass, blue night and dark mountains outside. A worn leather armchair, a low table with a white cup of coffee and an open leather case folder of blank papers. Bookshelves vanish into darkness. A narrow stone archway leads into a dark passage.",
'C':f"The top room of an old castle tower at dusk, round, with a high timber roof lost in darkness. Tall lancet windows stand side by side around the curved wall like a lantern, rain on all of them, showing storm clouds, a dark pine valley far below and the castle's other tower, black, all its windows unlit. A big round table in the middle with an open leather case folder of blank papers, a white cup of black coffee and an oil lamp. A small open iron stove glows on the right, {CAT} on a sheepskin in front of it. Low curved bookshelves under the windows, a brass telescope, an old arched door on the left.",
}
if __name__=='__main__':
    for k,p in P.items():
        for s in (31,32,33): zimg(f'{k}p{s}',p+STY,832,1472,s)
        for s in (31,32,33): zimg(f'{k}w{s}',p+STY,1472,896,s)
