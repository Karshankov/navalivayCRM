<template>
  <div class="order-page">
    <div :aria-label="acceptanceMessage" v-if="showAcceptance" class="ao-accepted" :style="acceptanceOriginStyle" @animationend.self="finishAcceptance" role="status"><div aria-hidden="true" class="accept-atmosphere"><div class="accept-halo"></div><div class="accept-background-embers"><i style="--x:62.8%;--y:13.9%;--s:1.84px;--dx:-22px;--dy:-34px;--d:0.47s;--phase:0.000s;--life:4.60s;--boost-size:3.04px;--bd:0.268s;--bt:0.686s;--travel:1.48"></i><i style="--x:86.1%;--y:18.6%;--s:2.07px;--dx:-38px;--dy:-63px;--d:0.35s;--phase:0.371s;--life:5.03s;--boost-size:3.42px;--bd:0.285s;--bt:0.686s;--travel:1.37"></i><i style="--x:6.4%;--y:27.1%;--s:2.64px;--dx:4px;--dy:-63px;--d:0.41s;--phase:0.742s;--life:5.46s;--boost-size:4.36px;--bd:0.344s;--bt:0.715s;--travel:1.31"></i><i style="--x:78.5%;--y:12.5%;--s:2.99px;--dx:16px;--dy:-56px;--d:0.11s;--phase:1.113s;--life:5.89s;--boost-size:4.93px;--bd:0.451s;--bt:0.686s;--travel:1.15"></i><i style="--x:92.1%;--y:37.6%;--s:1.38px;--dx:-32px;--dy:-28px;--d:0.42s;--phase:1.484s;--life:6.32s;--boost-size:2.28px;--bd:0.247s;--bt:0.724s;--travel:1.08"></i><i style="--x:78.3%;--y:67.5%;--s:2.42px;--dx:38px;--dy:-54px;--d:0.39s;--phase:1.855s;--life:4.60s;--boost-size:3.99px;--bd:0.486s;--bt:0.750s;--travel:1.79"></i><i style="--x:80.3%;--y:59.0%;--s:3.1px;--dx:6px;--dy:-36px;--d:0.03s;--phase:2.226s;--life:5.03s;--boost-size:5.12px;--bd:0.272s;--bt:0.956s;--travel:1.41"></i><i style="--x:25.0%;--y:34.0%;--s:1.38px;--dx:-21px;--dy:-69px;--d:0.19s;--phase:2.597s;--life:5.46s;--boost-size:2.28px;--bd:0.413s;--bt:0.872s;--travel:1.22"></i><i style="--x:62.5%;--y:39.7%;--s:1.95px;--dx:-23px;--dy:-60px;--d:0.66s;--phase:2.968s;--life:5.89s;--boost-size:3.22px;--bd:0.298s;--bt:0.878s;--travel:1.11"></i><i style="--x:63.6%;--y:58.3%;--s:1.49px;--dx:18px;--dy:-66px;--d:0.27s;--phase:3.339s;--life:6.32s;--boost-size:2.46px;--bd:0.243s;--bt:0.910s;--travel:1.51"></i><i style="--x:95.0%;--y:60.6%;--s:2.42px;--dx:15px;--dy:-29px;--d:0.54s;--phase:3.710s;--life:4.60s;--boost-size:3.99px;--bd:0.305s;--bt:0.822s;--travel:1.73"></i><i style="--x:25.1%;--y:14.4%;--s:1.84px;--dx:-19px;--dy:-63px;--d:0.66s;--phase:4.081s;--life:5.03s;--boost-size:3.04px;--bd:0.310s;--bt:0.683s;--travel:1.33"></i><i style="--x:84.6%;--y:35.9%;--s:2.64px;--dx:-8px;--dy:-25px;--d:0.32s;--phase:4.452s;--life:5.46s;--boost-size:4.36px;--bd:0.282s;--bt:0.769s;--travel:1.03"></i><i style="--x:28.4%;--y:30.7%;--s:2.42px;--dx:-19px;--dy:-43px;--d:0.63s;--phase:4.823s;--life:5.89s;--boost-size:3.99px;--bd:0.431s;--bt:0.922s;--travel:1.30"></i><i style="--x:40.7%;--y:28.7%;--s:3.45px;--dx:1px;--dy:-70px;--d:0.03s;--phase:5.194s;--life:6.32s;--boost-size:5.69px;--bd:0.334s;--bt:0.730s;--travel:1.76"></i><i style="--x:14.1%;--y:59.7%;--s:2.99px;--dx:-6px;--dy:-72px;--d:0.27s;--phase:0.365s;--life:4.60s;--boost-size:4.93px;--bd:0.459s;--bt:0.872s;--travel:1.14"></i><i style="--x:95.6%;--y:52.2%;--s:3.33px;--dx:29px;--dy:-74px;--d:0.50s;--phase:0.736s;--life:5.03s;--boost-size:5.49px;--bd:0.283s;--bt:0.909s;--travel:1.15"></i><i style="--x:66.7%;--y:52.8%;--s:1.72px;--dx:11px;--dy:-69px;--d:0.30s;--phase:1.107s;--life:5.46s;--boost-size:2.84px;--bd:0.412s;--bt:0.787s;--travel:1.02"></i><i style="--x:45.7%;--y:84.5%;--s:3.22px;--dx:-19px;--dy:-47px;--d:0.13s;--phase:1.478s;--life:5.89s;--boost-size:5.31px;--bd:0.289s;--bt:0.960s;--travel:1.26"></i><i style="--x:88.0%;--y:78.2%;--s:1.84px;--dx:11px;--dy:-42px;--d:0.11s;--phase:1.849s;--life:6.32s;--boost-size:3.04px;--bd:0.409s;--bt:0.907s;--travel:1.32"></i><i style="--x:75.6%;--y:50.9%;--s:2.42px;--dx:-16px;--dy:-59px;--d:0.26s;--phase:6.324s;--life:6.35s;--boost-size:3.99px;--bd:0.365s;--bt:0.941s;--travel:1.58"></i><i style="--x:58.0%;--y:33.6%;--s:1.95px;--dx:22px;--dy:-44px;--d:0.26s;--phase:0.122s;--life:6.29s;--boost-size:3.22px;--bd:0.370s;--bt:0.831s;--travel:1.36"></i><i style="--x:84.3%;--y:55.8%;--s:2.64px;--dx:19px;--dy:-40px;--d:0.40s;--phase:3.871s;--life:5.33s;--boost-size:4.36px;--bd:0.347s;--bt:0.875s;--travel:1.19"></i><i style="--x:70.3%;--y:56.2%;--s:2.99px;--dx:-5px;--dy:-76px;--d:0.25s;--phase:2.523s;--life:5.43s;--boost-size:4.93px;--bd:0.456s;--bt:0.743s;--travel:1.19"></i><i style="--x:19.2%;--y:48.0%;--s:1.72px;--dx:29px;--dy:-76px;--d:0.30s;--phase:5.135s;--life:5.97s;--boost-size:2.84px;--bd:0.481s;--bt:0.645s;--travel:1.33"></i><i style="--x:24.9%;--y:88.3%;--s:2.76px;--dx:7px;--dy:-64px;--d:0.57s;--phase:0.863s;--life:4.90s;--boost-size:4.55px;--bd:0.378s;--bt:0.794s;--travel:1.66"></i><i style="--x:11.8%;--y:35.5%;--s:2.3px;--dx:2px;--dy:-46px;--d:0.48s;--phase:1.595s;--life:5.10s;--boost-size:3.79px;--bd:0.408s;--bt:0.816s;--travel:1.00"></i><i style="--x:63.1%;--y:76.3%;--s:2.53px;--dx:-30px;--dy:-74px;--d:0.40s;--phase:3.815s;--life:5.11s;--boost-size:4.17px;--bd:0.486s;--bt:0.768s;--travel:1.29"></i><i style="--x:44.7%;--y:30.0%;--s:2.64px;--dx:28px;--dy:-70px;--d:0.22s;--phase:2.107s;--life:5.39s;--boost-size:4.36px;--bd:0.295s;--bt:0.709s;--travel:1.08"></i><i style="--x:27.7%;--y:61.8%;--s:1.38px;--dx:13px;--dy:-38px;--d:0.32s;--phase:4.868s;--life:6.55s;--boost-size:2.28px;--bd:0.273s;--bt:0.875s;--travel:1.24"></i><i style="--x:17.5%;--y:43.2%;--s:1.38px;--dx:31px;--dy:-39px;--d:0.43s;--phase:5.366s;--life:6.56s;--boost-size:2.28px;--bd:0.368s;--bt:0.868s;--travel:1.06"></i><i style="--x:34.5%;--y:83.5%;--s:3.1px;--dx:-20px;--dy:-29px;--d:0.12s;--phase:4.466s;--life:5.63s;--boost-size:5.12px;--bd:0.430s;--bt:0.708s;--travel:1.64"></i><i style="--x:5.6%;--y:77.4%;--s:2.53px;--dx:-31px;--dy:-56px;--d:0.25s;--phase:2.074s;--life:6.28s;--boost-size:4.17px;--bd:0.462s;--bt:0.798s;--travel:1.26"></i><i style="--x:34.3%;--y:94.4%;--s:2.99px;--dx:-34px;--dy:-29px;--d:0.23s;--phase:5.628s;--life:6.58s;--boost-size:4.93px;--bd:0.366s;--bt:0.955s;--travel:1.78"></i><i style="--x:57.1%;--y:44.6%;--s:2.42px;--dx:34px;--dy:-38px;--d:0.24s;--phase:3.484s;--life:5.82s;--boost-size:3.99px;--bd:0.419s;--bt:0.780s;--travel:1.32"></i><i style="--x:24.4%;--y:40.6%;--s:2.99px;--dx:-26px;--dy:-39px;--d:0.45s;--phase:5.452s;--life:6.01s;--boost-size:4.93px;--bd:0.414s;--bt:0.755s;--travel:1.63"></i><i style="--x:36.0%;--y:79.5%;--s:2.64px;--dx:21px;--dy:-45px;--d:0.26s;--phase:3.636s;--life:5.60s;--boost-size:4.36px;--bd:0.326s;--bt:0.842s;--travel:1.42"></i><i style="--x:10.3%;--y:45.8%;--s:3.22px;--dx:26px;--dy:-54px;--d:0.40s;--phase:2.901s;--life:6.11s;--boost-size:5.31px;--bd:0.371s;--bt:0.935s;--travel:1.71"></i><i style="--x:44.7%;--y:62.7%;--s:3.22px;--dx:-19px;--dy:-64px;--d:0.14s;--phase:1.678s;--life:5.05s;--boost-size:5.31px;--bd:0.435s;--bt:0.865s;--travel:1.32"></i><i style="--x:42.6%;--y:53.1%;--s:2.07px;--dx:5px;--dy:-47px;--d:0.42s;--phase:0.387s;--life:5.52s;--boost-size:3.42px;--bd:0.338s;--bt:0.801s;--travel:1.68"></i><i style="--x:16.0%;--y:24.3%;--s:1.38px;--dx:20px;--dy:-34px;--d:0.60s;--phase:0.432s;--life:5.05s;--boost-size:2.28px;--bd:0.424s;--bt:0.672s;--travel:1.19"></i><i style="--x:23.9%;--y:54.5%;--s:3.1px;--dx:-29px;--dy:-38px;--d:0.65s;--phase:5.815s;--life:6.48s;--boost-size:5.12px;--bd:0.255s;--bt:0.746s;--travel:1.66"></i><i style="--x:86.3%;--y:34.4%;--s:1.49px;--dx:-21px;--dy:-29px;--d:0.08s;--phase:1.430s;--life:5.66s;--boost-size:2.46px;--bd:0.397s;--bt:0.648s;--travel:1.60"></i><i style="--x:82.1%;--y:37.6%;--s:2.3px;--dx:-21px;--dy:-42px;--d:0.24s;--phase:3.800s;--life:5.50s;--boost-size:3.79px;--bd:0.394s;--bt:0.807s;--travel:1.02"></i><i style="--x:59.5%;--y:95.8%;--s:2.99px;--dx:3px;--dy:-36px;--d:0.19s;--phase:0.302s;--life:4.82s;--boost-size:4.93px;--bd:0.244s;--bt:0.665s;--travel:1.70"></i><i style="--x:57.6%;--y:63.4%;--s:2.07px;--dx:-18px;--dy:-42px;--d:0.22s;--phase:3.619s;--life:5.65s;--boost-size:3.42px;--bd:0.342s;--bt:0.660s;--travel:1.65"></i><i style="--x:51.2%;--y:94.8%;--s:2.76px;--dx:-2px;--dy:-72px;--d:0.13s;--phase:2.501s;--life:5.81s;--boost-size:4.55px;--bd:0.361s;--bt:0.760s;--travel:1.31"></i><i style="--x:65.3%;--y:22.1%;--s:1.72px;--dx:6px;--dy:-63px;--d:0.28s;--phase:6.120s;--life:6.17s;--boost-size:2.84px;--bd:0.292s;--bt:0.652s;--travel:1.63"></i><i style="--x:52.0%;--y:34.2%;--s:2.3px;--dx:-24px;--dy:-67px;--d:0.55s;--phase:4.981s;--life:5.08s;--boost-size:3.79px;--bd:0.461s;--bt:0.763s;--travel:1.46"></i><i style="--x:80.4%;--y:77.8%;--s:1.49px;--dx:8px;--dy:-46px;--d:0.17s;--phase:2.901s;--life:6.26s;--boost-size:2.46px;--bd:0.457s;--bt:0.649s;--travel:1.80"></i><i style="--x:16.3%;--y:75.0%;--s:2.53px;--dx:-34px;--dy:-56px;--d:0.13s;--phase:1.362s;--life:5.77s;--boost-size:4.17px;--bd:0.269s;--bt:0.770s;--travel:1.05"></i><i style="--x:72.4%;--y:44.4%;--s:3.33px;--dx:-4px;--dy:-59px;--d:0.51s;--phase:4.018s;--life:5.79s;--boost-size:5.49px;--bd:0.290s;--bt:0.696s;--travel:1.20"></i></div><div class="accept-background-glints"><i style="--x:9.3%;--y:17.4%;--size:33px;--gx:1px;--gy:-23px;--life:8.74s;--phase:5.66s;--bd:0.365s;--bt:0.886s"></i><i style="--x:36.3%;--y:13.4%;--size:40px;--gx:-7px;--gy:-15px;--life:9.46s;--phase:6.22s;--bd:0.374s;--bt:0.924s"></i><i style="--x:62.9%;--y:12.1%;--size:20px;--gx:-13px;--gy:-25px;--life:6.79s;--phase:2.92s;--bd:0.469s;--bt:0.732s"></i><i style="--x:89.7%;--y:12.8%;--size:23px;--gx:9px;--gy:-32px;--life:9.40s;--phase:1.54s;--bd:0.345s;--bt:0.866s"></i><i style="--x:10.9%;--y:43.3%;--size:34px;--gx:-8px;--gy:-20px;--life:6.09s;--phase:3.21s;--bd:0.313s;--bt:0.664s"></i><i style="--x:36.9%;--y:43.8%;--size:28px;--gx:-9px;--gy:-17px;--life:6.81s;--phase:5.66s;--bd:0.444s;--bt:0.839s"></i><i style="--x:64.2%;--y:44.9%;--size:32px;--gx:-1px;--gy:-17px;--life:8.93s;--phase:6.85s;--bd:0.348s;--bt:0.889s"></i><i style="--x:91.4%;--y:43.8%;--size:29px;--gx:-9px;--gy:-12px;--life:8.44s;--phase:3.10s;--bd:0.328s;--bt:0.788s"></i><i style="--x:10.7%;--y:71.3%;--size:25px;--gx:-10px;--gy:-13px;--life:5.89s;--phase:3.33s;--bd:0.301s;--bt:0.808s"></i><i style="--x:36.9%;--y:78.2%;--size:37px;--gx:3px;--gy:-13px;--life:6.94s;--phase:6.11s;--bd:0.337s;--bt:0.854s"></i><i style="--x:64.2%;--y:75.9%;--size:24px;--gx:-1px;--gy:-31px;--life:5.94s;--phase:5.08s;--bd:0.454s;--bt:0.940s"></i><i style="--x:89.6%;--y:75.1%;--size:35px;--gx:-7px;--gy:-16px;--life:8.92s;--phase:3.03s;--bd:0.409s;--bt:0.867s"></i></div></div><div class="ao-accept-content"><div aria-hidden="true" class="accept-impact"><i class="dash" style="--sx:21.9px;--sy:1.9px;--dx:71.5px;--dy:5.2px;--s:6.4px;--c:#1689e5;--rot:20.2deg;--delay:0.359s;--life:0.769s"></i><i class="diamond" style="--sx:20.9px;--sy:6.7px;--dx:57.2px;--dy:15.3px;--s:3.8px;--c:#0764d9;--rot:10.3deg;--delay:0.325s;--life:0.754s"></i><i class="diamond" style="--sx:19.6px;--sy:10.0px;--dx:71.2px;--dy:30.3px;--s:4.2px;--c:#0764d9;--rot:10.4deg;--delay:0.313s;--life:0.552s"></i><i class="dot" style="--sx:17.2px;--sy:13.7px;--dx:65.1px;--dy:42.9px;--s:5.3px;--c:#164bc7;--rot:54.5deg;--delay:0.399s;--life:0.591s"></i><i class="diamond" style="--sx:16.4px;--sy:14.6px;--dx:67.6px;--dy:50.0px;--s:4.6px;--c:#9edaff;--rot:60.4deg;--delay:0.401s;--life:0.732s"></i><i class="dot" style="--sx:13.4px;--sy:17.4px;--dx:40.6px;--dy:43.7px;--s:4.3px;--c:#1689e5;--rot:56.9deg;--delay:0.421s;--life:0.622s"></i><i class="dot" style="--sx:8.0px;--sy:20.5px;--dx:28.0px;--dy:59.5px;--s:6.5px;--c:#51b5ff;--rot:69.2deg;--delay:0.323s;--life:0.850s"></i><i class="dash" style="--sx:4.4px;--sy:21.6px;--dx:28.3px;--dy:115.8px;--s:5.7px;--c:#9edaff;--rot:87.9deg;--delay:0.369s;--life:0.610s"></i><i class="dash" style="--sx:-2.6px;--sy:21.8px;--dx:-15.2px;--dy:104.8px;--s:4.0px;--c:#0764d9;--rot:92.2deg;--delay:0.304s;--life:0.624s"></i><i class="diamond" style="--sx:-6.0px;--sy:21.2px;--dx:-20.0px;--dy:58.8px;--s:5.5px;--c:#51b5ff;--rot:110.8deg;--delay:0.404s;--life:0.614s"></i><i class="dash" style="--sx:-6.6px;--sy:21.0px;--dx:-42.3px;--dy:110.8px;--s:3.8px;--c:#9edaff;--rot:91.7deg;--delay:0.306s;--life:0.712s"></i><i class="dash" style="--sx:-13.6px;--sy:17.3px;--dx:-41.8px;--dy:44.0px;--s:4.8px;--c:#0764d9;--rot:124.9deg;--delay:0.404s;--life:0.550s"></i><i class="diamond" style="--sx:-14.6px;--sy:16.4px;--dx:-79.2px;--dy:73.7px;--s:4.6px;--c:#9edaff;--rot:123.0deg;--delay:0.340s;--life:0.719s"></i><i class="dash" style="--sx:-19.2px;--sy:10.8px;--dx:-59.4px;--dy:27.8px;--s:5.4px;--c:#0764d9;--rot:141.0deg;--delay:0.298s;--life:0.566s"></i><i class="dot" style="--sx:-20.6px;--sy:7.7px;--dx:-134.1px;--dy:41.4px;--s:6.1px;--c:#164bc7;--rot:178.5deg;--delay:0.290s;--life:0.633s"></i><i class="diamond" style="--sx:-20.9px;--sy:6.8px;--dx:-101.7px;--dy:27.3px;--s:6.3px;--c:#51b5ff;--rot:163.6deg;--delay:0.332s;--life:0.648s"></i><i class="dot" style="--sx:-21.9px;--sy:2.1px;--dx:-111.8px;--dy:8.8px;--s:5.6px;--c:#0764d9;--rot:188.9deg;--delay:0.385s;--life:0.768s"></i><i class="dot" style="--sx:-21.5px;--sy:-4.6px;--dx:-136.8px;--dy:-24.0px;--s:5.1px;--c:#164bc7;--rot:188.0deg;--delay:0.386s;--life:0.721s"></i><i class="diamond" style="--sx:-21.1px;--sy:-6.1px;--dx:-77.0px;--dy:-18.3px;--s:5.7px;--c:#9edaff;--rot:198.1deg;--delay:0.408s;--life:0.714s"></i><i class="diamond" style="--sx:-19.3px;--sy:-10.5px;--dx:-79.7px;--dy:-35.8px;--s:2.9px;--c:#1689e5;--rot:226.7deg;--delay:0.338s;--life:0.543s"></i><i class="dot" style="--sx:-17.1px;--sy:-13.9px;--dx:-98.0px;--dy:-66.3px;--s:5.9px;--c:#0764d9;--rot:224.1deg;--delay:0.330s;--life:0.812s"></i><i class="diamond" style="--sx:-13.8px;--sy:-17.1px;--dx:-79.1px;--dy:-81.2px;--s:5.2px;--c:#9edaff;--rot:238.7deg;--delay:0.423s;--life:0.771s"></i><i class="dot" style="--sx:-7.5px;--sy:-20.7px;--dx:-42.4px;--dy:-96.4px;--s:3.1px;--c:#51b5ff;--rot:257.8deg;--delay:0.320s;--life:0.672s"></i><i class="dash" style="--sx:-1.9px;--sy:-21.9px;--dx:-6.6px;--dy:-61.9px;--s:3.0px;--c:#164bc7;--rot:247.3deg;--delay:0.330s;--life:0.846s"></i><i class="dot" style="--sx:1.6px;--sy:-21.9px;--dx:5.5px;--dy:-61.3px;--s:6.2px;--c:#1689e5;--rot:273.2deg;--delay:0.401s;--life:0.750s"></i><i class="dot" style="--sx:3.4px;--sy:-21.7px;--dx:8.9px;--dy:-47.5px;--s:4.6px;--c:#1689e5;--rot:275.2deg;--delay:0.305s;--life:0.690s"></i><i class="diamond" style="--sx:7.6px;--sy:-20.7px;--dx:42.9px;--dy:-97.1px;--s:3.9px;--c:#0764d9;--rot:302.5deg;--delay:0.398s;--life:0.788s"></i><i class="dot" style="--sx:10.1px;--sy:-19.6px;--dx:63.1px;--dy:-101.8px;--s:6.3px;--c:#164bc7;--rot:292.2deg;--delay:0.333s;--life:0.566s"></i><i class="diamond" style="--sx:16.3px;--sy:-14.8px;--dx:42.8px;--dy:-32.3px;--s:6.1px;--c:#1689e5;--rot:318.4deg;--delay:0.371s;--life:0.575s"></i><i class="dash" style="--sx:16.7px;--sy:-14.3px;--dx:105.8px;--dy:-75.1px;--s:2.5px;--c:#0764d9;--rot:308.4deg;--delay:0.428s;--life:0.572s"></i><i class="dash" style="--sx:19.3px;--sy:-10.5px;--dx:94.7px;--dy:-42.8px;--s:5.1px;--c:#51b5ff;--rot:349.6deg;--delay:0.416s;--life:0.865s"></i><i class="dash" style="--sx:21.4px;--sy:-5.1px;--dx:127.9px;--dy:-25.5px;--s:4.3px;--c:#51b5ff;--rot:336.6deg;--delay:0.316s;--life:0.725s"></i></div><div class="ao-accept-mark"><span class="ao-accept-origin">Оформить заказ</span><svg aria-hidden="true" fill="none" viewBox="0 0 48 48"><path d="m13 24 8 8 15-17" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.5"></path></svg></div><strong>{{ acceptanceMessage }}</strong></div></div>
    <div class="order-atmosphere" aria-hidden="true">
      <i v-for="(style, index) in embers" :key="index" :style="style"></i>
    </div>
    <main class="order-content" :inert="showAcceptance || compositionOpen || cancelOpen">
      <section v-if="cancelled" class="ao-cancelled" aria-labelledby="cancelled-title">
        <h1 id="cancelled-title" ref="cancelledTitle" tabindex="-1">Заказ отменён</h1>
        <form class="ao-reason-form" @submit.prevent="submitFeedback">
          <fieldset>
            <legend>Почему отменили заказ?</legend>
            <label v-for="reason in cancelReasons" :key="reason.value" class="ao-reason">
              <input v-model="feedbackReason" type="radio" name="cancel-reason" :value="reason.value" />
              <span class="ao-reason-dot" aria-hidden="true"></span>
              {{ reason.label }}
            </label>
          </fieldset>
          <div class="ao-reason-other" :inert="feedbackReason !== 'other'">
            <textarea v-model="feedbackText" maxlength="300" :aria-label="feedbackPlaceholder"
              :placeholder="feedbackPlaceholder"></textarea>
          </div>
          <button type="submit" class="ao-reason-send" :disabled="!canSendFeedback || feedbackSending">Отправить ответ</button>
          <small v-if="feedbackError" role="alert">{{ feedbackError }}</small>
        </form>
        <button class="btn secondary assortment-button" type="button" @click="router.push('/')">В ассортимент</button>
      </section>
      <section v-else-if="!order" class="state-card">
        <p v-if="isLoading" role="status">Загружаем ваш заказ…</p>
        <template v-else-if="loadError">
          <p role="alert">{{ loadError }}</p>
          <button class="btn secondary" type="button" @click="loadOrder()">Попробовать снова</button>
        </template>
        <template v-else>
          <h1>Активного заказа нет</h1>
          <p>Когда оформите новый заказ, он появится здесь.</p>
          <button class="btn primary" type="button" @click="router.push('/')">В ассортимент</button>
        </template>
      </section>
      <template v-else>
        <section class="hero" aria-label="Статус заказа" aria-live="polite">
          <div v-if="!isReady" class="assembling-slot ao-assembling">
            <div class="ao-pack-motion" aria-hidden="true">
              <svg fill="none" viewBox="0 0 50 50" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                  <linearGradient id="active-order-sheet-white" x1="0" x2="1" y1="0" y2="1">
                  <stop stop-color="#fff">
                  </stop>
                  <stop offset="1" stop-color="#dce6f6">
                  </stop>
                  </linearGradient>
                  </defs>
                  <ellipse class="rx-shadow" cx="25" cy="43" rx="12" ry="2">
                  </ellipse>
                  <g class="rx-list">
                  <rect fill="#fff" fill-opacity=".32" height="34" rx="5" transform="rotate(7 26 25)" width="28" x="12" y="8">
                  </rect>
                  <rect fill="url(#active-order-sheet-white)" height="35" rx="5" width="28" x="10" y="6">
                  </rect>
                  <rect fill="#fff" height="6" rx="2.5" stroke="#e9eef8" stroke-width=".6" width="12" x="18" y="4">
                  </rect>
                  <g fill="#17304b">
                  <g class="rx-row">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="15">
                  </rect>
                  <rect height="1.3" opacity=".4" rx=".65" width="7" x="21" y="19">
                  </rect>
                  </g>
                  <g class="rx-row rx-row2">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="24">
                  </rect>
                  <rect height="1.3" opacity=".4" rx=".65" width="8" x="21" y="28">
                  </rect>
                  </g>
                  <g class="rx-row rx-row3">
                  <rect height="2.6" rx="1.3" width="11" x="21" y="33">
                  </rect>
                  </g>
                  </g>
                  <g fill="none" stroke="#7891ac" stroke-opacity=".35" stroke-width=".9">
                  <rect height="5" rx="1.4" width="5" x="14" y="14">
                  </rect>
                  <rect height="5" rx="1.4" width="5" x="14" y="23">
                  </rect>
                  <rect height="5" rx="1.4" width="5" x="14" y="32">
                  </rect>
                  </g>
                  <g fill="none" stroke="#23425f" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5">
                  <path class="rx-tick" d="m14.8 16.4 1.4 1.4 2.4-2.7">
                  </path>
                  <path class="rx-tick rx-tick2" d="m14.8 25.4 1.4 1.4 2.4-2.7">
                  </path>
                  <path class="rx-tick rx-tick3" d="m14.8 34.4 1.4 1.4 2.4-2.7">
                  </path>
                  </g>
                  </g>
                  </svg>
            </div>
            <div class="ao-pack-copy">
              <h1>Собираем заказ</h1>
              <p class="ao-pack-eta">Обычно занимает 2–3 минуты</p>
              <div class="ao-pack-meter" aria-hidden="true"><i></i></div>
            </div>
          </div>
          <div v-else class="ready-slot ao-ready">
            <div class="ao-ready-heading">
              <span class="ao-check" aria-hidden="true">
                <svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"
                  stroke-width="2.5" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>
              </span>
              <div>
                <h1>Заказ собран</h1>
                <p v-if="order.delivery_type === 'delivery'">Дождитесь сообщения в Telegram для дальнейших действий.</p>
                <p v-else-if="barcode.bars.length">Можно забирать! Покажите штрих-код продавцу.</p>
                <p v-else>Обновите заказ, чтобы получить штрихкод.</p>
              </div>
            </div>
          </div>
        </section>

        <section v-if="loadError" class="state-card">
          <p role="alert">{{ loadError }}</p>
          <button class="btn secondary" type="button" :disabled="isLoading" @click="loadOrder()">
            {{ isLoading ? "Обновляем…" : "Обновить заказ" }}
          </button>
        </section>

        <section v-if="isReady && order.delivery_type !== 'delivery'" class="pickup ao-code">
          <template v-if="barcode.bars.length">
            <svg class="barcode" :viewBox="`0 0 ${barcode.width} 56`" preserveAspectRatio="none"
              role="img" aria-label="Штрихкод для получения заказа">
              <rect v-for="bar in barcode.bars" :key="bar.x" :x="bar.x" y="0"
                :width="bar.width" height="56" fill="currentColor" />
            </svg>
            <small>Штрих-код для получения</small>
          </template>
          <button v-else type="button" :disabled="isLoading" @click="loadOrder()">Код для получения пока недоступен · Обновить</button>
        </section>

        <section class="ao-body">
          <button class="composition-toggle" type="button" :aria-expanded="compositionOpen"
            :aria-controls="compositionOpen ? 'active-order-items' : undefined" @click="openComposition">
            <span class="section-title">Состав заказа <small>{{ orderQuantity }} {{ pluralProducts(orderQuantity) }}</small></span>
            <span class="ao-thumbs" aria-hidden="true">
              <span v-for="item in previewItems" :key="item.id" class="mini-thumb">
                <img v-if="item.image" :src="item.image" alt="" decoding="async" />
                <small v-if="item.quantity > 1" class="quantity-badge">×{{ item.quantity }}</small>
              </span>
              <span v-if="displayItems.length > 5" class="more-thumbs">+{{ displayItems.length - 4 }}</span>
              <span v-if="!hintSeen && previewItems.length" class="tap-hint">
                <i class="tap-wave"></i><i class="tap-contact"></i><i class="tap-pointer"></i>
              </span>
            </span>
          </button>
          <dl class="order-facts">
            <div><dt>Получение</dt><dd>{{ order.delivery_type === "delivery" ? "Яндекс доставка" : "Самовывоз" }}</dd></div>
            <div v-if="order.delivery_type === 'delivery' && order.delivery_address" data-test="my-order-delivery-address">
              <dt>Адрес получения</dt>
              <dd>{{ order.delivery_address }}</dd>
            </div>
            <div><dt>Оплата</dt><dd>{{ paymentLabel }}</dd></div>
            <div v-if="Number(order.bad_weather_discount_amount || 0) > 0" data-test="my-order-bad-weather-discount">
              <dt>Плохая погода</dt>
              <dd style="color: #e10b0b; font-weight: 700">−{{ formatPrice(Number(order.bad_weather_discount_amount)) }} BYN</dd>
            </div>
            <div class="order-due"><dt>Итого</dt><dd>{{ formatPrice(order.final_amount) }} BYN</dd></div>
            <div class="order-reward"><dt>Кэшбэк после покупки</dt><dd>{{ rewardLabel }}</dd></div>
          </dl>
        </section>

        <div class="actions">
          <p v-if="errorMessage && !cancelOpen" class="order-error" role="alert">{{ errorMessage }}</p>
          <button class="btn primary" type="button"
            :disabled="isEditingOrder || isCancellingOrder || !order.can_edit" @click="handleEditOrder">
            <span>{{ isEditingOrder ? "Открываем корзину…" : "Изменить заказ" }}</span>
            <svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"
              stroke-width="1.8" viewBox="0 0 24 24"><path d="m14 5 5 5M5 19l4-1L20 7l-4-4L5 14z" /></svg>
          </button>
          <button class="btn secondary" type="button"
            :disabled="isEditingOrder || isCancellingOrder || !order.can_cancel" @click="cancelOpen = true">Отменить заказ</button>
        </div>
      </template>
    </main>

    <CustomerModalShell :open="compositionOpen" bottom title="Состав заказа"
      max-width="420px" @close="compositionOpen = false">
      <div id="active-order-items" class="order-items">
        <article v-for="lot in orderLots" :key="lot.instanceId" class="ao-lot">
          <div class="ao-lot-head">
            <span class="thumb ao-lot-thumb">
              <img v-if="lot.image" :src="lot.image" :alt="lot.title" loading="lazy" decoding="async" />
            </span>
            <div class="item-name">
              <small class="ao-lot-label">ЛОТ</small>
              <b>{{ lot.title }}</b>
              <div class="ao-lot-heading">
                <strong class="ao-lot-price">{{ formatPrice(lot.totalPrice) }} BYN</strong>
                <button
                  type="button"
                  class="ao-lot-disclosure"
                  :class="{ 'ao-lot-disclosure--open': Boolean(expandedOrderLots[lot.instanceId]) }"
                  :aria-expanded="Boolean(expandedOrderLots[lot.instanceId])"
                  @click="toggleOrderLot(lot.instanceId)"
                >
                  <span>{{ expandedOrderLots[lot.instanceId] ? 'Свернуть состав лота' : 'Посмотреть состав лота' }}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <div class="ao-lot-details" :class="{ 'ao-lot-details--open': Boolean(expandedOrderLots[lot.instanceId]) }">
            <div class="ao-lot-details-inner">
              <div class="ao-lot-composition">
                <div v-for="(part, idx) in lot.parts" :key="`${lot.instanceId}-${idx}`" class="ao-lot-part">
                  <div class="ao-lot-part-copy">
                    <small v-if="part.stepLabel">{{ part.stepLabel }}</small>
                    <b>{{ part.title }}<template v-if="part.quantity > 1"> ×{{ part.quantity }}</template></b>
                    <span v-if="part.variantName" class="ao-lot-part-variant">{{ part.variantName }}</span>
                  </div>
                  <span v-if="part.isGift" class="ao-lot-part-gift">Подарок</span>
                </div>
              </div>
            </div>
          </div>
        </article>
        <article v-for="item in displayItems" :key="item.id" class="item">
          <span class="thumb">
            <img v-if="item.image" :src="item.image" alt="" loading="lazy" decoding="async" />
          </span>
          <div class="item-name">
            <small v-if="item.group_name">{{ item.group_name }}</small>
            <b>{{ item.base_product_title || item.product_title }}</b>
            <small v-if="item.variant_name">{{ item.variant_name }}</small>
          </div>
          <div class="item-price">
            <b>{{ formatPrice(item.total_price) }} BYN</b>
            <small>{{ item.quantity }} шт.</small>
          </div>
        </article>
      </div>
      <template #footer>
        <div v-if="order" class="total sheet-total"><span>Итого за этот заказ</span><strong>{{ formatPrice(order.final_amount) }} BYN</strong></div>
        <button class="btn primary sheet-action" type="button" @click="compositionOpen = false">Готово</button>
      </template>
    </CustomerModalShell>

    <CustomerModalShell :open="cancelOpen" bottom title="Отменить заказ?"
      max-width="420px" :close-disabled="isCancellingOrder" @close="closeCancel">
      <p class="sheet-copy">После подтверждения заказ будет отменён.</p>
      <p v-if="errorMessage" class="order-error" role="alert">{{ errorMessage }}</p>
      <template #footer>
        <div class="sheet-actions">
          <button class="btn primary sheet-action sheet-danger" type="button"
            :disabled="isCancellingOrder || !order?.can_cancel" @click="handleCancelOrder">
            {{ isCancellingOrder ? "Отменяем…" : "Да, отменить заказ" }}
          </button>
          <button class="btn secondary sheet-action" type="button" :disabled="isCancellingOrder" @click="closeCancel">Оставить заказ</button>
        </div>
      </template>
    </CustomerModalShell>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { onPageActivated, onPageDeactivated } from "@/composables/usePage";
import CustomerModalShell from "@/components/CustomerModalShell.vue";
import { useRouter } from "vue-router";
import { useCartStore } from "@/stores/cart";
import { useCatalogStore } from "@/stores/catalog";
import { useActiveOrderStore } from "@/stores/activeOrder";
import { useWholesaleStore } from "@/stores/wholesale";
import {
  fetchMyActiveOrder,
  getTelegramIdentity,
  type CustomerActiveOrder,
} from "@/utils/customerOrders";
import { withTelegramAuthHeaders } from "@/utils/telegramAuth";
import { buildBarcode } from "@/utils/code128";

const router = useRouter();
const cartStore = useCartStore();
const catalogStore = useCatalogStore();
const activeOrderStore = useActiveOrderStore();
const wholesaleStore = useWholesaleStore();

const order = ref<CustomerActiveOrder | null>(activeOrderStore.order);

const barcode = computed(() => buildBarcode(order.value?.pickup_barcode));
const rewardLabel = computed(() => {
  if (order.value?.no_cashback_accrual || order.value?.all_items_non_accruable) {
    return "0 BYN (не начисляется)";
  }
  const minor = order.value?.expected_cashback_minor;
  if (minor === 0 && orderLots.value.length > 0) {
    return "0 BYN (не начисляется)";
  }
  return minor == null ? "—" : "+" + (minor / 100).toFixed(2).replace(".", ",") + " BYN";
});
const paymentLabel = computed(() => {
  const current = order.value;
  if (!current) return "";
  if (current.final_amount === 0) return current.cashback_redeemed_minor ? "Кэшбэком" : "Без доплаты";
  if (current.delivery_type === "delivery" || current.payment_type === "bank_transfer") return "Переводом";
  if (current.card_amount_minor && current.cash_due_minor) return "Картой и наличными";
  return current.payment_type === "card" ? "Картой" : "Наличными";
});
const isLoading = ref(!activeOrderStore.order && activeOrderStore.status !== "ready");
const loadError = ref("");
const compositionOpen = ref(false);
const cancelOpen = ref(false);
const cancelled = ref(false);
const cancelledTitle = ref<HTMLElement | null>(null);
const hintSeen = ref(false);
const embers = Array.from({ length: 28 }, (_, index) => ({
  "--x": `${(index * 47 + 7) % 100}%`,
  "--y": `${(index * 39 + 11) % 100}%`,
  "--size": `${2 + index % 4}px`,
  "--delay": `${-(index % 8)}s`,
  "--duration": `${6 + index % 6}s`,
  "--color": "#1689e5",
}));
const cancelReasons = [
  { value: "cheaper", label: "Нашёл в другом месте дешевле" },
  { value: "today", label: "Не могу забрать сегодня" },
  { value: "other", label: "Другая причина" },
] as const;
type CancelReason = (typeof cancelReasons)[number]["value"];
const feedbackReason = ref<CancelReason | null>(null);
const feedbackText = ref("");
const feedbackDone = ref(false);
const feedbackSending = ref(false);
const feedbackError = ref("");
const cancelledOrderId = ref<string | null>(null);
const feedbackPlaceholder = "Поделись причиной, станем лучше благодаря твоей обратной связи";
const canSendFeedback = computed(() =>
  Boolean(feedbackReason.value && (feedbackReason.value !== "other" || feedbackText.value.trim())),
);
const isCancellingOrder = ref(false);
const isEditingOrder = ref(false);
const errorMessage = ref("");

const showAcceptance = ref(false);
const acceptanceMessage = ref("Заказ принят");
const acceptanceOriginStyle = ref<Record<string, string>>({});
let acceptanceTimer: number | undefined;
function finishAcceptance() { showAcceptance.value = false; window.clearTimeout(acceptanceTimer); }
let pollTimer: number | undefined;
let loadSequence = 0;
let isFetching = false;
let activeLoadController: AbortController | null = null;
const LOAD_TIMEOUT_MS = 4500;
const POLL_INTERVAL_MS = 2500;

const isReady = computed(() => order.value?.status === "in_progress");
const orderQuantity = computed(() => order.value?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0);
const expandedOrderLots = ref<Record<string, boolean>>({});
function toggleOrderLot(instanceId: string) {
  expandedOrderLots.value = {
    ...expandedOrderLots.value,
    [instanceId]: !expandedOrderLots.value[instanceId],
  };
}

const orderLots = computed(() => {
  const buckets = new Map<string, {
    instanceId: string;
    title: string;
    image: string | null;
    totalPrice: number;
    parts: Array<{ stepLabel: string; title: string; variantName: string | null; quantity: number; isGift: boolean }>;
  }>();
  for (const item of order.value?.items || []) {
    if (!item.lot_instance_id) continue;
    const key = String(item.lot_instance_id);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        instanceId: key,
        title: item.lot_title || "Лот",
        image: item.lot_image || item.image || null,
        totalPrice: 0,
        parts: [],
      };
      buckets.set(key, bucket);
    }
    bucket.totalPrice += Number(item.total_price || 0);
    if (!bucket.image && item.image) bucket.image = item.image;
    const rawTitle = String(item.base_product_title || item.product_title || "").trim();
    const rawGroup = String(item.group_name || "").trim();
    const fullTitle =
      rawGroup && !rawTitle.toLowerCase().startsWith(rawGroup.toLowerCase())
        ? `${rawGroup} — ${rawTitle}`
        : rawTitle;
    bucket.parts.push({
      stepLabel: item.lot_step_label || item.group_name || "",
      title: fullTitle,
      variantName: item.variant_name || null,
      quantity: Number(item.quantity || 1),
      isGift: Boolean(item.lot_is_gift),
    });
  }
  return [...buckets.values()];
});

const displayItems = computed(() => {
  const grouped = new Map<string, NonNullable<typeof order.value>["items"][number]>();
  for (const item of order.value?.items || []) {
    if (item.lot_instance_id) continue;
    const key = JSON.stringify([item.product_id, item.variant_id || null]);
    const current = grouped.get(key);
    if (current) { current.quantity += item.quantity; current.total_price += item.total_price; }
    else grouped.set(key, { ...item });
  }
  return [...grouped.values()];
});
const previewItems = computed(() => {
  const all = [
    ...orderLots.value.map((l) => ({ id: `lot:${l.instanceId}`, image: l.image, quantity: 1 })),
    ...displayItems.value.map((i) => ({ id: i.id, image: i.image, quantity: i.quantity })),
  ];
  return all.length > 5 ? all.slice(0, 4) : all;
});

function openComposition() {
  compositionOpen.value = true;
  hintSeen.value = true;
}

function closeCancel() {
  if (isCancellingOrder.value) return;
  cancelOpen.value = false;
  errorMessage.value = "";
}

async function submitFeedback() {
  if (!canSendFeedback.value || !cancelledOrderId.value || feedbackSending.value) return;
  feedbackSending.value = true;
  feedbackError.value = "";
  try {
    const response = await fetch(`/api/orders/${encodeURIComponent(cancelledOrderId.value)}/cancellation-feedback`, {
      method: "POST",
      headers: withTelegramAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ reason: feedbackReason.value, comment: feedbackText.value }),
    });
    if (!response.ok) throw new Error("Не удалось отправить ответ. Попробуйте ещё раз.");
    feedbackDone.value = true;
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("app-toast", {
          detail: { message: "Спасибо за обратную связь!", type: "success" },
        }),
      );
    }
    await router.push("/");
  } catch (error) {
    feedbackError.value = error instanceof Error ? error.message : "Не удалось отправить ответ.";
  } finally {
    feedbackSending.value = false;
  }
}

function abortPendingLoad() {
  if (activeLoadController) {
    activeLoadController.abort();
    activeLoadController = null;
  }
}

async function loadOrder(options: { silent?: boolean } = {}) {
  if (cancelled.value || isFetching || isCancellingOrder.value || isEditingOrder.value) return;
  isFetching = true;
  const sequence = ++loadSequence;
  const controller = new AbortController();
  activeLoadController = controller;
  const timeoutId = window.setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);

  if (!options.silent && !order.value) {
    isLoading.value = true;
  }

  try {
    const nextOrder = await fetchMyActiveOrder(getTelegramIdentity(), controller.signal);
    if (sequence !== loadSequence) return;
    if (order.value?.id !== nextOrder?.id) {
      compositionOpen.value = false;
      cancelOpen.value = false;
      hintSeen.value = false;
    }
    order.value = nextOrder;
    activeOrderStore.setOrder(nextOrder);
    loadError.value = "";
  } catch (error: unknown) {
    if (sequence !== loadSequence) return;
    const isAbort = error instanceof DOMException && error.name === "AbortError";
    if (!options.silent && !order.value) {
      loadError.value = isAbort
        ? "Сервер отвечает слишком долго. Проверьте интернет и попробуйте снова."
        : error instanceof Error
          ? error.message
          : "Не удалось загрузить заказ";
    } else if (!isAbort) {
      console.error("[MyOrder] Failed to refresh order", error);
    }
  } finally {
    window.clearTimeout(timeoutId);
    if (activeLoadController === controller) {
      activeLoadController = null;
    }
    if (sequence === loadSequence) {
      isFetching = false;
      isLoading.value = false;
    }
  }
}

async function handleEditOrder() {
  if (!order.value?.can_edit || isEditingOrder.value || isCancellingOrder.value) return;

  isEditingOrder.value = true;
  try {
    if (order.value.is_wholesale) {
      wholesaleStore.applyOrderWholesaleContext({
        code: order.value.wholesale_code,
        secret: order.value.wholesale_secret,
        label: order.value.wholesale_tier_label,
        minOrderAmount: order.value.wholesale_min_amount,
        minQuantity: order.value.wholesale_min_quantity,
      });
    } else if (wholesaleStore.isWholesale) {
      wholesaleStore.clearContext();
    }

    cartStore.replaceItemsFromOrder(order.value.items);
    cartStore.startOrderEdit(order.value.id, {
      revision: order.value.audit_revision,
      originalItems: order.value.items,
      options: { deliveryType: order.value.delivery_type, paymentMethod: order.value.payment_type === "card" ? "card" : "cash", redeem: Number(order.value.cashback_redeemed_minor || 0) > 0 },
      reservedItems: order.value.stock_deducted ? order.value.items : [],
    });
    try {
      await catalogStore.fetchAllProducts({ force: true, strict: true });
    } catch (catalogError) {
      console.warn("[MyOrder] Failed to refresh current catalog", catalogError);
      if (!catalogStore.allProducts.length) {
        errorMessage.value = "Не удалось загрузить актуальные цены. Попробуйте ещё раз.";
        return;
      }
    }
    cartStore.syncItemPricesFromCatalog();
    await router.push({ name: "category", params: { slug: "zhidkosti" } });
  } catch (error) {
    console.warn("[MyOrder] Failed to open order editor", error);
    errorMessage.value = "Не удалось открыть редактирование заказа. Попробуйте ещё раз.";
  } finally {
    isEditingOrder.value = false;
  }
}

async function handleCancelOrder() {
  if (!order.value?.can_cancel || isCancellingOrder.value || isEditingOrder.value) return;
  if (!cancelOpen.value) return;

  isCancellingOrder.value = true;
  ++loadSequence; // A pre-cancellation poll cannot restore a cancelled order.
  errorMessage.value = "";

  const orderId = order.value.id;
  try {
    const identity = getTelegramIdentity();
    const response = await fetch(`/api/orders/${orderId}/cancel-by-customer`, {
      method: "POST",
      headers: withTelegramAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        telegram_id: identity.telegramId || undefined,
        telegram_username: identity.telegramUsername || undefined,
      }),
    });

    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true || result.order_id !== orderId || result.status !== "cancelled") {
      throw new Error(result?.message || "Не удалось отменить заказ");
    }

    cancelledOrderId.value = orderId;
    cartStore.clearOrderEdit();
    cartStore.clearCart();
    activeOrderStore.clearOrder();
    order.value = null;
    cancelOpen.value = false;
    cancelled.value = true;
    await nextTick();
    cancelledTitle.value?.focus();
  } catch (error: unknown) {
    console.error("[MyOrder] Failed to cancel order", error);
    errorMessage.value = (error instanceof Error && error.message) || "Не удалось отменить заказ";
  } finally {
    isCancellingOrder.value = false;
  }
}

const priceFormatter = new Intl.NumberFormat("ru-BY", { maximumFractionDigits: 2 });

function formatPrice(value: number) {
  return priceFormatter.format(value);
}

function pluralProducts(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return 'товар';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'товара';
  return 'товаров';
}

function refreshOnWake() {
  if (document.hidden) return;
  void loadOrder({ silent: true });
}

let isPollingActive = false;

function checkAcceptanceHistoryState() {
  if (window.history.state?.rezonanceOrderAccepted) {
    const message = window.history.state.rezonanceAcceptanceMessage;
    if (["Заказ принят", "Заказ изменён", "Заказ сохранён"].includes(message)) acceptanceMessage.value = message;
    const origin = window.history.state.rezonanceAcceptanceOrigin;
    if (origin && Number.isFinite(origin.width) && origin.width > 0 && Number.isFinite(origin.from)) acceptanceOriginStyle.value = { "--accept-width": `${origin.width}px`, "--accept-from": `${origin.from}px` };
    window.history.replaceState({ ...window.history.state, rezonanceOrderAccepted: false, rezonanceAcceptanceOrigin: null, rezonanceAcceptanceMessage: null }, "");
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { showAcceptance.value = true; acceptanceTimer = window.setTimeout(finishAcceptance, 1800); }
  }
}

function startPolling() {
  if (isPollingActive) return;
  isPollingActive = true;
  pollTimer = window.setInterval(() => {
    if (!document.hidden) void loadOrder({ silent: true });
  }, POLL_INTERVAL_MS);
  document.addEventListener("visibilitychange", refreshOnWake);
}

function stopPolling() {
  if (!isPollingActive) return;
  isPollingActive = false;
  window.clearInterval(pollTimer);
  pollTimer = undefined;
  document.removeEventListener("visibilitychange", refreshOnWake);
}

onMounted(() => {
  checkAcceptanceHistoryState();
  if (!order.value && activeOrderStore.order) {
    order.value = activeOrderStore.order;
    isLoading.value = false;
  }
  const hasKnownState = Boolean(order.value) || activeOrderStore.status === "ready";
  void loadOrder({ silent: hasKnownState });
  startPolling();
});

onPageActivated(() => {
  isEditingOrder.value = false;
  isCancellingOrder.value = false;
  cancelled.value = false;
  cancelledOrderId.value = null;
  feedbackDone.value = false;
  feedbackReason.value = null;
  feedbackText.value = "";
  feedbackError.value = "";
  checkAcceptanceHistoryState();
  if (
    activeOrderStore.order &&
    (!order.value ||
      activeOrderStore.order.id !== order.value.id ||
      activeOrderStore.order.status !== order.value.status)
  ) {
    order.value = activeOrderStore.order;
    isLoading.value = false;
  }
  const hasKnownState = Boolean(order.value) || activeOrderStore.status === "ready";
  void loadOrder({ silent: hasKnownState });
  startPolling();
});

onPageDeactivated(() => {
  ++loadSequence;
  abortPendingLoad();
  isFetching = false;
  window.clearTimeout(acceptanceTimer);
  showAcceptance.value = false;
  stopPolling();
});

onUnmounted(() => {
  ++loadSequence;
  abortPendingLoad();
  window.clearTimeout(acceptanceTimer);
  stopPolling();
});
</script>

<style scoped src="./my-order-rezonance.css"></style>
<style scoped>
.ao-lot {
  border-bottom: 1px solid #ebebee;
  padding: 2px 0 10px;
}
.ao-lot-head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 0 4px;
}
.ao-lot-thumb {
  margin-top: 2px;
  flex: none;
}
.ao-lot-label {
  color: #797a84;
  font-size: 10px;
  font-weight: 600;
}
.ao-lot-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.ao-lot-price {
  font-size: 13px;
  font-weight: 650;
  color: #202124;
  font-variant-numeric: tabular-nums;
}
.ao-lot-disclosure {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 26px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #0867d6;
  font: inherit;
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}
.ao-lot-disclosure svg {
  width: 12px;
  height: 12px;
  transition: transform 0.32s cubic-bezier(0.22, 0.8, 0.24, 1);
}
.ao-lot-disclosure--open svg {
  transform: rotate(180deg);
}
.ao-lot-details {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  visibility: hidden;
  transition: grid-template-rows 0.36s cubic-bezier(0.22, 0.8, 0.24, 1), opacity 0.24s ease, visibility 0s 0.36s;
}
.ao-lot-details--open {
  grid-template-rows: 1fr;
  opacity: 1;
  visibility: visible;
  transition: grid-template-rows 0.36s cubic-bezier(0.22, 0.8, 0.24, 1), opacity 0.24s ease, visibility 0s;
}
.ao-lot-details-inner {
  min-height: 0;
  overflow: hidden;
}
.ao-lot-composition {
  margin: 4px 0 6px 55px;
  padding: 3px 0 2px 10px;
  border-left: 2px solid #e8ebf0;
  display: grid;
  gap: 10px;
}
.ao-lot-part {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
}
.ao-lot-part-copy {
  display: grid;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.ao-lot-part-copy small {
  color: #797a84;
  font-size: 10px;
  font-weight: 600;
}
.ao-lot-part-copy b {
  font-size: 12px;
  font-weight: 600;
  color: #202124;
  overflow-wrap: anywhere;
}
.ao-lot-part-variant {
  font-size: 11px;
  color: #797a84;
}
.ao-lot-part-gift {
  font-size: 10px;
  font-weight: 600;
  color: #0867d6;
  white-space: nowrap;
}
</style>
