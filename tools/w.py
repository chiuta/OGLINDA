import sys
def W(code, text):
    lines = text.strip("\n").split("\n")
    open(f'src/lang/{code}.txt','w',encoding='utf-8').write("\n".join(f"{i:02d}|{s}" for i,s in enumerate(lines))+"\n")
    print(code, len(lines))
