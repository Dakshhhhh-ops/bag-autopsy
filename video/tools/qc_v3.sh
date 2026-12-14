# v3 QC numbers (from video/): length, loudness, black, freeze
F=bag-autopsy-demo-v3.mp4
echo "duration $(ffprobe -v error -show_entries format=duration -of csv=p=0 $F)"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt,sample_rate -of compact $F
ffmpeg -nostats -hide_banner -i $F -filter_complex ebur128=peak=true -f null - 2>&1 | sed -n '/Summary/,$p' | grep -E "I:|Peak:|LRA:"
echo "black:"; ffmpeg -hide_banner -i $F -vf blackdetect=d=0.1:pix_th=0.10 -an -f null - 2>&1 | grep -o "black_start.*"
echo "freeze:"; ffmpeg -hide_banner -i $F -vf freezedetect=n=0.003:d=1.5 -an -f null - 2>&1 | grep -o "freeze_[a-z]*: [0-9.]*" | paste - - - 
