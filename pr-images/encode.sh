set -e
cd /tmp/b487
for name in slope flat;do
 if [ "$name" = slope ];then labels=('Cross-slope stance' 'Uphill' 'Downhill' 'Traverse');else labels=('Level stance' 'Forward' 'Reverse direction' 'Crossing');fi
 font=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
 args="hstack=inputs=2,pad=1280:800:0:46:color=0x17222d,drawbox=x=638:y=46:w=4:h=720:color=0x17222d:t=fill,drawtext=fontfile=$font:text='Before':fontsize=23:fontcolor=white:x=24:y=12,drawtext=fontfile=$font:text='After':fontsize=23:fontcolor=0x95e5c2:x=664:y=12"
 for i in 0 1 2 3;do args="$args,drawtext=fontfile=$font:text='${labels[$i]}   /   Seed 7   /   Hrothi Huskarl':fontsize=18:fontcolor=white:x=(w-tw)/2:y=774:enable='between(n,$((i*36)),$((i*36+35)))'";done
 ffmpeg -y -loglevel error -framerate 24 -i "${name}0-%03d.jpg" -framerate 24 -i "${name}1-%03d.jpg" -filter_complex "$args" -pix_fmt yuv420p -c:v libx264 -preset veryfast -crf 17 -movflags +faststart "${name}.mp4"
done
