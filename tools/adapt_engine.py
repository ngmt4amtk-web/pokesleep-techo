"""固定版への最小の追加: 通常産出の枠別個数と模擬の空欄別集計。"""
from pathlib import Path
p = Path(__file__).resolve().parents[1] / 'app/js/vendor/nitoyon-engine.js'
s = p.read_text()
replacements = {
 'y.overflowCount+=u.overflowIngsPerSlot[m.index]': 'y.overflowCount+=u.overflowIngsPerSlot[m.index],m.produced=(m.produced||0)+g/t.ingSlotCount*m.count-u.overflowIngsPerSlot[m.index]',
 'o.count+=s*o.countPerHelp': 'o.count+=s*o.countPerHelp;for(const slot of o.slots)slot.produced=(slot.produced||0)+a/t.ingSlotCount*slot.count',
 'P[y]*t.ingStrengthRate': 'P[y.startsWith("枠:")?y.split(":")[2]:y]*t.ingStrengthRate',
}
for old, new in replacements.items():
    if new in s:
        continue
    assert old in s, f'固定版との対応を確認できません: {old}'
    s = s.replace(old, new)
p.write_text(s)
