import sys
from PIL import Image
out,cols,*fs=sys.argv[1:]; cols=int(cols); im=[Image.open(f) for f in fs]; w,h=im[0].size; r=-(-len(im)//cols)
o=Image.new('RGB',(w*cols,h*r))
for i,m in enumerate(im): o.paste(m.convert('RGB'),((i%cols)*w,(i//cols)*h))
o.save(out)
