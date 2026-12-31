import shell from './shell.html'
import {editBirth} from './profile.mjs'
import {civilDayEdges} from './civil-day.mjs'
import {readState, updateState, replaceState, loadJournal, mergeJournal, clearJournal, clearAll, settled, hasPendingWrites,
  usesVault, openVault} from './storage.mjs'
import {saveFile} from './files.mjs'
import {showStorageFailure, showMigrationPending} from './storage-recovery.mjs'
import {abandonRust, forgetEngine, restoreEngine, showEngineOption} from './engine-option.mjs'

window.ASTRA_ENGINE_OPTION={restore:restoreEngine,abandon:abandonRust}
function start(E){
let savedProfile=null, appearance='system'
try {
 const raw=readState()
 if(['system','light','dark'].includes(raw.appearance))appearance=raw.appearance
 if(raw.profile){E.validateProfile(raw.profile);savedProfile=raw.profile}
}catch(error){console.warn(error.message)}
document.body.innerHTML=shell
const A=E.Astronomy,zone='Europe/Paris',obs=new A.Observer(48.8566,2.3522,35)
const EXAMPLE={date:'2000-08-03',time:'09:30',latitude:48.8566,longitude:2.3522,timezone:zone}
let profile=savedProfile?{...savedProfile,city:savedProfile.place?.label||'Mon profil',unknown:savedProfile.timeKnown===false}:null
let chart=E.natalChart(profile||EXAMPLE),roman='I II III IV V VI VII VIII IX X XI XII'.split(' ')
const sig=E.signNames, zod=Array.from('♈♉♊♋♌♍♎♏♐♑♒♓'),glyphs=Array.from('☉☽☿♀♂♃♄♅♆♇'), planets=E.BODIES, titles=E.BODY_FR
const paris=x=>E.isoDay(x,zone),dateOf=iso=>new Date(iso+'T12:00Z'),pad=n=>String(n).padStart(2,'0'), monthNames='janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split(' '), weekday='Dimanche Lundi Mardi Mercredi Jeudi Vendredi Samedi'.split(' '),inc=(x,n)=>new Date(+dateOf(x)+n*86400000).toISOString().slice(0,10),midnight=x=>E.localToUtc(x,'00:00',zone),hmf=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit'}),hm=x=>hmf.format(new Date(x)).replace(':',' h '),cap=x=>x[0].toUpperCase()+x.slice(1)
const signAt=l=>sig[Math.floor(E.mod(l)/30)],pos=l=>signAt(l)+' '+Math.floor(l%30)+'°'+pad(Math.floor(l%1*60))+'′',dtf=x=>+x.slice(-2)+' '+monthNames[+x.slice(5,7)-1]
let day=paris(new Date()),dark=false,view='jour',choice=0,mode=0,full=true
let cache=new Map()
function memo(key,fn){if(!cache.has(key))cache.set(key,fn());return cache.get(key)}
function sunTimes(iso){return memo('s'+iso,()=>{let t=midnight(iso),rise=A.SearchRiseSet('Sun',obs,1,t,1).date,set=A.SearchRiseSet('Sun',obs,-1,t,1).date;return [+rise,+set]})}
function automatic(now){
let [a,b]=sunTimes(paris(now)), m=(a+b)/2
let stops=[[a-4200000,3],[a,0],[Math.min(a+9600000,m),1],[Math.max(b-9600000,m),1],[b,2],[b+4800000,3]]
for(let n=1;n<stops.length;n++){let [p,f]=stops[n-1],[q,k]=stops[n];if(now<p)break;if(now<=q){let u=(now-p)/(q-p),v=u*u*(3-2*u);return mix(hues[f],hues[k],v)}}return hues[3]}
function month(x){let first=x.slice(0,8)+'01';return memo('grid'+first,()=>{let t=dateOf(first),prev=(t.getUTCDay()+6)%7,days=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate(),rows=Math.ceil((days+prev)/7),phases={},entries=[],ingress
let q=A.SearchMoonQuarter(midnight(first));for(let i=0;i<6;i++,q=A.NextMoonQuarter(q)){let key=paris(q.time.date);if(key.slice(0,7)===x.slice(0,7))phases[key]=q.quarter}
let start=inc(first,-prev)
for(let j=0;j<rows*7;j++){
 let date=inc(start,j),outside=date.slice(0,7)!==first.slice(0,7),change=E.sunSignIngress(date,zone),k=Math.floor(E.dailySky(date,zone).sunLongitude/30)
 if(!outside&&change)ingress={...change,date}
 entries.push({date,outside,k,change,phase:phases[date]})}
return {entries,rows,ingress,phases,first,days}})}
const paths={"\u2648": ["M854 0Q854 600 711.0 986.5Q568 1373 399 1373Q270 1373 253.0 1274.5Q236 1176 236 1142Q236 1014 320 886H186Q93 1018 93 1179Q93 1311 174.5 1404.5Q256 1498 402 1498Q774 1498 905 725Q913 676 918 636Q922 676 930 725Q1062 1498 1433 1498Q1580 1498 1661.0 1404.5Q1742 1311 1742 1179Q1742 1018 1649 886H1515Q1600 1014 1600 1143Q1600 1177 1583.0 1275.0Q1566 1373 1436 1373Q1268 1373 1125.0 986.5Q982 600 982 0Z", 1836], "\u2649": ["M917 860Q770 860 667.0 756.5Q564 653 564.0 506.0Q564 359 667.0 256.0Q770 153 917.0 153.0Q1064 153 1167.5 256.0Q1271 359 1271.0 506.0Q1271 653 1168.5 756.5Q1066 860 917 860ZM917 1010Q1048 1015 1124 1076Q1210 1142 1258.5 1232.0Q1307 1322 1387.5 1409.0Q1468 1496 1653 1496V1388Q1530 1388 1446.5 1232.0Q1363 1076 1232 968Q1211 949 1188 934Q1234 904 1277 863Q1423 714 1423 504Q1423 295 1275.5 147.5Q1128 0 917 0Q709 0 561.0 147.5Q413 295 413 504Q413 714 561 863Q602 905 650 935Q626 949 605 968Q476 1076 390.5 1232.0Q305 1388 183 1388V1496Q368 1496 461.0 1409.0Q554 1322 590.0 1232.0Q626 1142 711 1076Q788 1015 917 1010Z", 1836], "\u264a": ["M530 1276Q362 1298 192 1350V1498Q539 1408 919.0 1408.0Q1299 1408 1642 1498V1347Q1466 1300 1300 1276V222Q1466 199 1642 152V0Q1299 91 919.0 91.0Q539 91 192 0V148Q362 201 530 222ZM682 234Q798 247 915 247Q915 247 1148 234V1265Q1032 1252 915 1252Q915 1252 682 1265Z", 1836], "\u264b": ["M1251 241Q1345 241 1411.5 307.5Q1478 374 1478.0 469.0Q1478 564 1412.0 630.0Q1346 696 1251.0 696.0Q1156 696 1090.0 630.0Q1024 564 1024.0 469.0Q1024 374 1090.0 307.5Q1156 241 1251 241ZM1060 64Q748 66 566.0 86.0Q384 106 231 149V273Q484 189 666.0 178.0Q848 167 907 167Q1037 167 1029 193Q898 301 898 468Q898 615 1000.5 718.5Q1103 822 1250 822Q1399 822 1502.0 718.5Q1605 615 1605.0 468.0Q1605 321 1501 218Q1428 141 1305.0 103.0Q1182 65 1060 64ZM585 759Q679 759 745.5 825.0Q812 891 812.0 986.0Q812 1081 745.5 1147.0Q679 1213 585.0 1213.0Q491 1213 424.0 1147.0Q357 1081 357.0 986.0Q357 891 423.5 825.0Q490 759 585 759ZM775 1391Q1088 1389 1270.0 1368.5Q1452 1348 1605 1305V1182Q1352 1266 1171.0 1276.5Q990 1287 932 1287Q799 1287 807 1261Q938 1153 938 987Q938 839 835.5 735.5Q733 632 586 632Q437 632 334.0 735.5Q231 839 231 987Q231 1133 335 1236Q408 1313 530.5 1351.5Q653 1390 775 1391Z", 1836], "\u264c": ["M660 396Q735 425 760.0 481.5Q785 538 785 577Q785 612 771 647Q742 722 685.5 747.0Q629 772 590 772Q554 772 519 758Q444 728 419.5 672.5Q395 617 395 578Q395 543 409 507Q439 431 494.5 406.5Q550 382 589 382Q624 382 660 396ZM672 1134Q672 1295 783.5 1395.5Q895 1496 1075 1496Q1247 1496 1356.0 1385.5Q1465 1275 1465 1099Q1465 912 1320.0 661.0Q1175 410 1175 230Q1179 106 1313 103Q1384 103 1484 191L1549 119Q1422 0 1311 0Q1212 0 1140.0 60.5Q1068 121 1068 232Q1068 431 1211.5 671.5Q1355 912 1355 1106Q1355 1240 1273.0 1322.5Q1191 1405 1059 1405Q932 1405 857.0 1327.5Q782 1250 782 1121Q782 1061 805.0 988.5Q828 916 853 854Q890 756 894.5 692.0Q899 628 899 611Q899 524 867 456Q816 341 700 296Q644 274 588 274Q528 274 441.5 311.5Q355 349 308 469Q286 523 286 579Q286 639 313 699Q364 813 481 859Q536 880 591 880Q667 880 741 839Q749 839 749 852Q749 878 710.5 970.0Q672 1062 672 1134Z", 1836], "\u264d": ["M680 1496Q743 1496 802.5 1397.0Q862 1298 862 1170Q902 1289 1001.0 1392.5Q1100 1496 1175 1496Q1237 1496 1278.0 1412.5Q1319 1329 1319 1110V908Q1367 1033 1432.5 1092.5Q1498 1152 1566 1152Q1626 1152 1676.0 1036.0Q1726 920 1726 647Q1726 239 1345 -82Q1346 -176 1492 -369H1324Q1278 -328 1204 -167Q1037 -268 862 -275V-159Q1053 -131 1177 -44L1168 173V1028Q1168 1046 1168 1063Q1168 1344 1122 1345Q1064 1344 997.5 1235.5Q931 1127 868 927V0H717V922Q717 1243 701.5 1296.0Q686 1349 651 1349Q651 1349 650 1349Q650 1349 649 1349Q608 1349 518.5 1236.0Q429 1123 410 908V0H261V1089Q261 1279 109 1470H251Q369 1391 405 1215Q428 1308 519.5 1402.0Q611 1496 680 1496ZM1319 618V58Q1577 308 1601 646Q1601 839 1578.5 908.5Q1556 978 1528 978Q1528 978 1524 978Q1494 978 1422.5 875.0Q1351 772 1319 618Z", 1836], "\u264e": ["M171 259H1665V107H171ZM728 506H171V658H525Q458 762 458 893Q458 1078 586.5 1207.5Q715 1337 900 1337Q1086 1337 1215.5 1207.5Q1345 1078 1345 893Q1345 762 1277 658H1665V506H1072V658H1071Q1089 671 1106 688Q1192 773 1192 894Q1192 1016 1107.0 1101.0Q1022 1186 900.0 1186.0Q778 1186 693.0 1101.0Q608 1016 608 894Q608 773 693 688Q709 671 728 658Z", 1836], "\u264f": ["M1280 271Q1280 160 1331.5 97.5Q1383 35 1472 34H1561V152H1565L1768 -21L1565 -196L1561 -192V-74H1472Q1269 -74 1201 46Q1157 120 1149 238L1128 1028Q1128 1046 1128 1063Q1128 1344 1082 1345Q1024 1344 957.5 1235.5Q891 1127 828 927V0H677V922Q677 1243 661.5 1296.0Q646 1349 611 1349Q611 1349 610 1349Q610 1349 609 1349Q568 1349 478.5 1236.0Q389 1123 370 908V0H221V1089Q221 1279 69 1470H211Q329 1391 365 1215Q388 1308 479.5 1402.0Q571 1496 640 1496Q703 1496 762.5 1397.0Q822 1298 822 1170Q862 1289 961.0 1392.5Q1060 1496 1135 1496Q1197 1496 1238.0 1412.5Q1279 1329 1279 1110V908L1280 272Z", 1836], "\u2650": ["M1514 728V1236L809 531L1126 214L1018 106L701 423L277 -1L276 0L170 106L169 107L593 531L276 848L277 849L383 955L384 956L701 639L1406 1344H898V1496H1666V728Z", 1836], "\u2651": ["M851 1496Q958 1496 998.5 1063.0Q1039 630 1064 634Q1173 855 1368 855Q1489 855 1565.5 760.0Q1642 665 1642 562Q1642 417 1570.5 331.5Q1499 246 1357 246Q1202 246 1080 379Q1036 219 973.0 111.5Q910 4 772 0H604V118L758 119Q880 123 985 499Q935 515 903.0 909.5Q871 1304 813 1304Q777 1304 700.0 1070.5Q623 837 623 642Q623 627 623 613L465 611Q465 864 394.5 1112.0Q324 1360 192 1366V1463Q339 1463 419.5 1352.0Q500 1241 540 966Q586 1167 631 1255Q672 1346 733.0 1421.0Q794 1496 851 1496ZM1137 510Q1230 365 1360 365Q1521 365 1530 562Q1523 719 1364 738Q1212 738 1137 510Z", 1836], "\u2652": ["M176 413Q501 684 616 684Q661 684 674 644Q698 573 754.0 573.0Q810 573 896.0 644.0Q982 715 1038 715Q1092 715 1116 644Q1142 573 1199.0 573.0Q1256 573 1342 644Q1385 680 1426 680Q1550 680 1659 364L1565 313Q1502 498 1407 498Q1356 498 1296 445Q1210 369 1154.0 369.0Q1098 369 1073 444Q1045 522 986 522Q931 522 848 455Q761 384 706 384Q650 384 625 456Q601 526 547 526Q492 526 363.0 419.5Q234 313 229 313L176 411ZM176 884Q500 1153 616 1153Q660 1153 674 1114Q698 1044 754 1044Q809 1044 895 1114Q982 1186 1037.0 1186.0Q1092 1186 1115 1114Q1142 1044 1198 1044Q1255 1044 1341 1114Q1384 1149 1425 1149Q1550 1149 1659 834L1565 784Q1502 969 1407 969Q1356 969 1296 915Q1209 838 1154 838Q1098 838 1072 914Q1045 992 986 992Q931 992 847 924Q761 853 705 853Q650 853 625 925Q601 997 546.0 997.0Q491 997 362.5 890.5Q234 784 229 784L176 881Z", 1836], "\u2653": ["M1038 665 797 662Q765 324 487 3L322 0Q629 351 656 662H360V834H656Q628 1144 321 1496L487 1493Q765 1173 797 834H1039Q1070 1173 1349 1493L1514 1496Q1207 1144 1180 834H1475L1474 662H1178Q1207 351 1514 0L1348 3Q1069 324 1038 662Z", 1836], "\u2609": ["M1666 748Q1666 437 1447.0 218.5Q1228 0 917 0Q608 0 389.0 218.5Q170 437 170 748Q170 942 270.5 1122.5Q371 1303 551.0 1399.5Q731 1496 917 1496Q1106 1496 1286.0 1399.5Q1466 1303 1566.0 1123.5Q1666 944 1666 748ZM243 748Q243 468 440.0 271.5Q637 75 917.0 75.0Q1197 75 1394.0 271.5Q1591 468 1591 748Q1591 925 1501.0 1086.0Q1411 1247 1249.0 1334.0Q1087 1421 917.0 1421.0Q747 1421 585.0 1334.0Q423 1247 333.0 1086.0Q243 925 243 748ZM1105 748Q1105 670 1050.5 615.5Q996 561 918 561Q841 561 786.0 615.5Q731 670 731 748Q731 797 756.0 842.0Q781 887 826.0 911.0Q871 935 918.0 935.0Q965 935 1010.0 911.0Q1055 887 1080.0 842.0Q1105 797 1105 748Z", 1836], "\u263d": ["M894 1495Q1289 1495 1561 1118Q1667 945 1667 747Q1667 355 1271 98Q1092 0 916 0H867Q820 0 739 15V21Q1016 100 1141 277Q1296 479 1296 747Q1296 1147 962 1371Q826 1451 733 1467V1470Q733 1481 882 1495ZM922 1433V1430Q1379 1233 1379 741Q1379 339 1042 107L999 83V79H1005Q1091 79 1249 162Q1482 314 1564 558Q1593 651 1593 744V753Q1593 1070 1246 1331Q1083 1433 925 1433Z", 1836], "\u263f": ["M873 1110Q913 1084 949 1048Q1082 917 1082 728Q1082 540 950 416Q842 316 699 302V93L915 95V-5L695 -6L696 -208H567L566 -5H364V93H566L564 302Q417 315 308 416Q175 540 175 728Q175 917 308 1048Q344 1084 384 1110Q344 1135 308 1172Q175 1303 175 1491V1499H317V1489Q317 1359 408 1269Q493 1186 610 1179H648Q764 1186 849 1269Q940 1359 940 1489V1499H1082V1491Q1082 1303 949 1172Q913 1135 873 1110ZM648 1040H610Q493 1034 408 950Q317 861 317.0 731.0Q317 601 408.5 516.0Q500 431 630 431Q757 431 848.5 516.0Q940 601 940.0 731.0Q940 861 849 950Q764 1034 648 1040Z", 1257], "\u2640": ["M750 1319Q586 1319 470.5 1205.0Q355 1091 355 927Q355 764 470.5 656.0Q586 548 750 548Q911 548 1028.0 656.0Q1145 764 1145 927Q1145 1091 1028.0 1205.0Q911 1319 750 1319ZM344 532Q175 689 175 927Q175 1166 343.0 1332.0Q511 1498 750 1498Q986 1498 1155.5 1332.0Q1325 1166 1325.0 927.0Q1325 688 1156 532Q1020 406 840 388V124H1112V0H840V-257H660V0H388V124H660V389Q479 406 344 532Z", 1500], "\u2642": ["M737 918Q573 918 457.5 804.0Q342 690 342.0 526.0Q342 362 457.5 254.0Q573 146 737 146Q898 146 1015.0 254.0Q1132 362 1132.0 526.0Q1132 690 1015.0 804.0Q898 918 737 918ZM1149 135Q981 -29 737 -29Q502 -29 332.0 129.5Q162 288 162.0 526.0Q162 764 334.5 934.5Q507 1105 737 1096Q965 1088 1077 985L1438 1333H1067L1207 1475H1701V983L1558 840V1213L1200 865Q1312 719 1312 526Q1312 294 1149 135Z", 1836], "\u2643": ["M781 531V532Q903 532 988.0 617.5Q1073 703 1073.0 824.0Q1073 945 988.5 1030.5Q904 1116 781 1116Q660 1116 574.5 1030.5Q489 945 489 824V822H339Q339 1007 468.0 1137.0Q597 1267 781 1267Q968 1267 1097.0 1137.0Q1226 1007 1226 822Q1226 654 1117 531H1344V1496H1495V0H1344V380H339V531Z", 1836], "\u2644": ["M554 1165H448V1316H554V1496H706V1316H884V1165H706V778Q817 887 969 887Q1147 887 1266.5 758.0Q1386 629 1386 442Q1386 352 1316.0 237.5Q1246 123 1246 2V0H1095Q1095 132 1165.5 251.0Q1236 370 1236 442Q1236 565 1158.5 649.5Q1081 734 970 734Q860 734 783.0 649.0Q706 564 706 442V0H554Z", 1836], "\u2645": ["M782 262Q782 205 821.5 166.0Q861 127 917 127Q972 127 1011.5 166.0Q1051 205 1051 262Q1051 317 1012.0 356.5Q973 396 917.0 396.0Q861 396 821.5 356.5Q782 317 782 262ZM993 511Q1054 493 1102 445Q1178 369 1178.0 261.0Q1178 153 1102.0 76.5Q1026 0 917 0Q810 0 733.5 76.5Q657 153 657.0 261.0Q657 369 733 445Q780 494 842 511V907H554V470H248V621H403V1344H248V1496H554V1058H842V1496H993V1058H1281V1496H1586V1344H1433V621H1586V470H1281V907H993Z", 1836], "\u2646": ["M994 187V0H843V187H667V338H843V477Q678 499 556 621Q406 771 405 986V1070L261 928L260 1068L405 1221H557L701 1068V928L557 1070V986H559V984H557Q558 833 662 729Q740 650 843 630V1344L698 1203L697 1342L843 1496H994L1139 1342V1203L994 1344V631Q1095 651 1172 729Q1278 835 1278 985V986H1279V1075L1135 933L1134 1073L1279 1226H1431L1575 1073V933L1431 1075V986H1432V982Q1431 771 1281 621Q1159 500 994 477V338H1169V187Z", 1836], "\u2647": ["M500 1496H909Q1211 1496 1311 1288Q1343 1211 1343 1116Q1343 850 1092 758Q1033 741 979 741H637V146H1271L1279 138V8L1271 0H500L492 8V1487ZM637 1356V880H963Q1093 880 1165 1010Q1181 1036 1189 1116Q1189 1280 1027 1340Q990 1356 909 1356Z", 1836]};function glyph(x,y,name,size,c){let [d,w]=paths[name];let sc=size/2048;return g("Glyphe-"+name,path(d,c,I,0),'transform="translate('+(x-w*sc/2)+' '+y+') scale('+sc+' '+(-sc)+')"')}
let lunar=false
function lunaGrid(m){return memo('luna'+m.first,()=>m.entries.map(v=>({...v,k:Math.floor(E.dailySky(v.date,zone).moonLongitude/30),change:moonPassage(v.date)})))}
const I='#32213A',P='#FFFAF0',R='#FF95A9',Y='#FFDC81',L='#CEB9E6'
const times=['Aube','Midi','Soir','Nuit'],hues=['#ffad92','#80d6ee','#f48781','#705293']
function mix(a,b,x){return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-x)+parseInt(b.slice(i,i+2),16)*x).toString(16).padStart(2,'0')).join('')}
function g(id,body,attr=''){return '<g id="'+id+'" '+attr+'>'+body+'</g>'}
function pen(c,w){return w?' stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"':''}
function path(d,f='none',s=I,w=1.6){return '<path d="'+d+'" fill="'+f+'"'+pen(s,w)+'/>'}
function b(x,y,w,h,r,c,s=I,z=0){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"'+pen(s,z)+'/>'}
function o(x,y,r,c,s=I,z=0){return '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"'+pen(s,z)+'/>'}
function t(x,y,v,size,c=I,font='Nunito',weight=700,align='start',sp=0){return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+c+'" font-family="'+font+'" font-weight="'+weight+'" text-anchor="'+align+'" letter-spacing="'+sp+'">'+v+'</text>'}
function spark(x,y,r,f=Y){return '<g transform="translate('+x+' '+y+') scale('+r/10+')">'+path('M0 -13 Q1 -2 9 0 Q1 2 0 13 Q-1 2 -9 0 Q-1 -2 0 -13Z',f,I,14/r)+'</g>'}
function art(){
let moon=path('M212 47C161 23 104 60 104 112C104 166 157 203 216 172C189 175 175 166 174 152Q174 144 186 136Q193 131 181 126Q190 125 188 119Q205 115 194 107Q184 101 181 82Q167 61 212 47Z','#FFF0CF',I,2.4)
+path('M161 52C109 70 98 144 158 173M126 133Q132 152 151 161M158 141Q161 151 168 155M156 91Q167 84 179 91M155 100Q165 109 179 103M158 103L155 107M163 105L161 110M170 106V110M176 105L178 109M176 126Q180 128 185 126','none',I,1.55)
+'<ellipse cx="163" cy="120" rx="9" ry="6" fill="#F39C98" transform="rotate(-16 163 120)"/>'+spark(244,101,25)+path('M244 84v34','none',I,1)
let clouds=path('M0 181Q13 170 34 182C41 149 81 153 85 183Q106 175 116 194Q134 188 151 205H206Q221 188 240 193C248 158 282 163 290 189Q306 180 321 195Q338 168 360 180V248H0Z',L,I,2)
+path('M0 204Q13 183 41 198Q63 176 85 203Q105 196 114 218H152Q163 201 185 211Q201 195 219 205Q237 181 257 203Q292 190 300 210Q318 193 332 209Q345 195 360 204V249H0Z','#FFB9A1',I,2)
+path('M0 220Q15 206 32 222Q43 215 50 222C58 195 85 201 90 221Q111 215 117 228Q135 219 147 234H181Q193 216 217 225Q226 209 247 218C257 195 286 202 291 222Q308 213 323 230Q339 216 360 226V250H0Z','#FFF1D8',I,2)
+path('M45 181Q54 159 75 182M250 186Q261 165 278 186M14 206Q27 198 42 209Q59 192 75 204M222 212Q238 195 251 210M292 216Q304 208 318 215M15 234H54Q63 233 63 226Q65 215 77 221M93 236H119M197 237H231Q243 236 245 228M257 222Q267 207 280 224M272 237H300M336 238H349','none',I,1.2)
return g('Lune',moon)+g('Nuages',clouds)+g('Etoiles',spark(42,57,11,P)+spark(65,132,8)+spark(287,35,10)+spark(316,123,9,P)+[[22,111],[92,28],[283,149],[330,67],[80,84],[228,19],[229,163],[37,151]].map(([x,y],j)=>o(x,y,j%2?2:2.5,j%2?P:Y,I,1)).join(''))}
const degs=(v,r)=>v*Math.PI/180
// Draw the retrograde glyph consistently across mobile fonts.
function rxPath(color){
 return path('M-3.5 3.8V-4.9H-.2C3.9-4.9 3.9-.3-.2-.3H-3.5M-1.6-.3L3.8 5M3.5.6L-.7 5','none',color,1.55)
}
function rxInline(p){
 return chart.retrogrades[p]?'<span class="rx-inline" role="img" aria-label="rétrograde" title="Rétrograde">'+svg(rxPath('currentColor'),'-6 -6 12 12')+'</span>':''
}
function wheel(x,y,r,fg,paper){
let scale=r/145,h=chart.houses,asc=h.ascendant,pp=chart.positions,lab=E.layoutPlanetLabels(pp,16),parts='',pt=(l,d)=>[+(x-d*Math.cos(degs(l-asc))*scale).toFixed(2),+(y+d*Math.sin(degs(l-asc))*scale).toFixed(2)]
let ln=(u,v,c,w=1)=>path('M'+u+'L'+v,'none',c,w)
parts+=o(x,y,r,paper,fg,1.7)
for(let k=0;k<12;k++){let a=k*30,bb=a+30
parts+=path('M'+pt(a,145)+' A '+r+' '+r+' 0 0 0 '+pt(bb,145)+' L '+pt(bb,119)+' A '+119*scale+' '+119*scale+' 0 0 1 '+pt(a,119)+'Z',tone(k),I,1)
let [gx,gy]=pt(a+15,132);parts+=glyph(gx,gy+5*scale,zod[k],19*scale,I)
let u=h.cusps[k],v=h.cusps[(k+1)%12],[tx,ty]=pt(u+E.mod(v-u)/2,74)
parts+=ln(pt(u,64),pt(u,119),fg,k%3===0?1.7:1)+t(tx,ty+3*scale,roman[k],12*scale,fg,'Nunito',700,'middle')}
for(let r2 of [63,85])parts+=o(x,y,r2*scale,'none',fg,.7)
for(let a of chart.aspects){if(!full&&a.orb>2&&!(mode===2&&chart.aspects[choice]===a))continue
let col=['Carré','Opposition'].includes(a.aspect)?(dark?'#FF9FAF':'#9D2245'):(dark?'#93D7EF':'#286380')
parts+=ln(pt(pp[a.a],62),pt(pp[a.b],62),col,mode===2&&chart.aspects[choice%chart.aspects.length]===a?3.5:1.35).replace("/>",["Carré","Opposition"].includes(a.aspect)?' stroke-dasharray="4 3"/>':"/>")}
planets.forEach((v,k)=>{let l=lab[v].labelLongitude,rx=chart.retrogrades[v],[px,py]=pt(l,rx?106:101),act=mode===0&&k===choice
parts+=ln(pt(pp[v],118),pt(l,rx?116:111),fg,1.3)+o(...pt(pp[v],117),1.7,fg)
parts+=o(px,py,10.6*scale,act?R:paper,I,act?1:0)
parts+=glyph(px,py+5.4*scale,glyphs[k],18*scale,act?I:fg)
if(rx){
 let [rxX,rxY]=pt(l+5,92.6)
 parts+='<g data-retro="'+v+'" transform="translate('+rxX+' '+rxY+') scale('+scale+')"><title>'+titles[v]+' rétrograde ℞</title>'+o(0,0,7,paper)+rxPath(dark?'#ffafbe':'#912349')+'</g>'
}
})
return g('Roue',parts)}
const originalIcons=[["Ce jour","<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42\"/>"],["Calendrier","<rect x=\"3\" y=\"4\" width=\"18\" height=\"17\" rx=\"2\"/><path d=\"M7 2v4m10-4v4M3 9h18M8 13h2m4 0h2m-8 4h2m4 0h2\"/>"],["Mon ciel","<path d=\"m12 2 2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7L12 2Z\"/>"],["Paramètres","<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-1.9 1.9-.06-.06A1.7 1.7 0 0 0 16 18.43a1.7 1.7 0 0 0-1 .97V21h-2v-1.6a1.7 1.7 0 0 0-1-.97 1.7 1.7 0 0 0-1.85.34l-.06.06-1.9-1.9.06-.06A1.7 1.7 0 0 0 8.6 15 1.7 1.7 0 0 0 7.6 14H6v-2h1.6a1.7 1.7 0 0 0 1-.99 1.7 1.7 0 0 0-.34-1.85L8.2 9.1l1.9-1.9.06.06a1.7 1.7 0 0 0 1.85.34 1.7 1.7 0 0 0 .99-1V5h2v1.6a1.7 1.7 0 0 0 1 .99 1.7 1.7 0 0 0 1.85-.34l.06-.06 1.9 1.9-.06.06A1.7 1.7 0 0 0 19.4 11a1.7 1.7 0 0 0 1 .99H22v2h-1.6a1.7 1.7 0 0 0-1 .99Z\" transform=\"translate(-1 -1)\"/>"]]
const moods=['','Très mal','Mal','Mitigé','Bien','Très bien'];
const levels=[1,2,3,4,5];
const shades=[[],
 ['Détresse','Colère','Angoisse','Épuisement'],
 ['Tristesse','Frustration','Inquiétude','Solitude'],
 ['Nostalgie','Hésitation','Lassitude','Surprise'],
 ['Sérénité','Soulagement','Fierté','Tendresse'],
 ['Joie','Enthousiasme','Émerveillement','Gratitude']
];
const eyes={
 calm:'M19 32q5 5 10 0M39 32q5 5 10 0',
 smile:'M19 34q5-8 10 0M39 34q5-8 10 0',
 dot:'M24 30v4M44 30v4',
 low:'M19 33h10M39 33h10',
 sad:'M18 27q6 0 10-4M40 23q4 4 10 4M24 32v3M44 32v3',
 tense:'M18 24l10 5m12 0 10-5M24 33v2M44 33v2',
 shut:'M20 28l7 5-7 3M48 28l-7 5 7 3',
 star:'M18 34q5-9 10 0M40 34q5-9 10 0'
};
const mouths={
 sad:'M27 47q7-8 14 0',flat:'M29 43h10',soft:'M29 42q5 5 10 0',
 wide:'M25 40q9 12 18 0',tiny:'M32 44a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
 unsure:'M28 45q3-4 6-1t6-1',grin:'M27 44q8 4 14-3',open:'M27 41h14q-7 14-14 0Z'
};
const looks=[[],
 [['shut','sad','tear'],['tense','sad'],['sad','tiny','drop'],['low','unsure','tired']],
 [['calm','sad','tear'],['tense','flat'],['sad','unsure'],['dot','sad']],
 [['calm','soft','tear'],['dot','unsure','brow'],['low','flat','tired'],['dot','tiny']],
 [['calm','soft'],['calm','wide','drop'],['dot','grin','brow'],['smile','soft','heart']],
 [['smile','open'],['shut','wide'],['star','tiny','sparkle'],['calm','wide','heart']]
];
const ornaments={
 sparkle:'<path d="M24 14q0 7 6 8-6 0-6 6 0-6-6-6 6-1 6-8M44 14q0 7 6 8-6 0-6 6 0-6-6-6 6-1 6-8" fill="#573e75"/>',
 tear:'<path d="M21 37q-6 10 0 10t0-10" fill="#dcf5ff" stroke="#52576f" stroke-width=".8"/>',
 drop:'<path d="M52 20q-6 10 0 10t0-10" fill="#dcf5ff" stroke="#52576f" stroke-width=".8"/>',
 tired:'<path d="M20 37q4 3 8 0M40 37q4 3 8 0" fill="none" stroke="#735164" stroke-width="1.5"/>',
 brow:'<path d="M18 25q4-5 10-2" stroke="#30263f" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
 heart:'<path d="M34 22Q22 12 30 12Q33 12 34 15Q35 12 38 12Q46 12 34 22" fill="#b41d56"/>'
};
function choiceName(entry){return shades[entry.mood]?.[entry.shade]||'';}
function expressionLabel(entry){return [moods[entry.mood],choiceName(entry)].filter(Boolean).join(' · ');}

function face(n,shade=null){
 const variation=looks[n][shade];
 const expressions=['',
 'M19 28q5 3 10-2m10 0q5 5 10 2M21 36q3 2 6 0m14 0q3 2 6 0M27 48q7-9 14 0',
 'M20 32q4 5 8 0m12 0q4 5 8 0M28 45q6-5 12 0',
 'M24 31v4m20-4v4M29 43h10',
 'M20 34q4-7 8 0m12 0q4-7 8 0M27 41q7 8 14 0',
 'M18 33q5-10 10 0m12 0q5-10 10 0'
 ];
 return `<svg class="planet" viewBox="0 0 68 68" aria-hidden="true">
 <circle cx="34" cy="34" r="29" stroke="#38223E" stroke-width="1.7" fill="var(--p${n})"/>
 <path d="M12 15A29 29 0 0 0 58 51Q36 65 19 47Q8 34 12 15" fill="#362342" opacity=".09"/>
 <g fill="#fff" opacity=".48"><ellipse cx="22" cy="15" rx="6" ry="3" transform="rotate(-29 22 15)"/><circle cx="31" cy="12" r="2"/></g>
 <path d="${variation?eyes[variation[0]]+mouths[variation[1]]:expressions[n]}" stroke="#30263f" stroke-width="3.5" stroke-linecap="round" fill="none"/>
 <g fill="#e2556f" opacity=".29"><ellipse cx="17" cy="40" rx="4" ry="2.4"/><ellipse cx="51" cy="40" rx="4" ry="2.4"/></g>

 ${variation?(ornaments[variation[2]]||''):''}
 ${!variation&&n===5?'<path d="M23 39Q34 41 45 39C43 55 25 55 23 39" fill="#30263f"/><path d="M27 48Q34 43 41 48Q34 55 27 48" fill="#ff9da1"/>':''}
 ${!variation&&n===1?'<path d="M21 38q-6 9 0 9t0-9" fill="#dcf5ff" stroke="#52576f" stroke-width=".8"/>':''}
 <path d="M55 3Q56 11 63 12Q56 13 55 21Q54 13 47 12Q54 11 55 3Z" fill="#fff9df" stroke="#473452" stroke-width="1.25"/></svg>`;
}
const themes={relations:'Relations',travail:'Travail',sante:'Bien-être',creation:'Créativité',repos:'Repos',autre:'Autre'};

const $=q=>document.querySelector(q),app=$('#app'),page=$('main'),nav=$('nav'),dlg=$('dialog'),gear=$('#gear'),sys=matchMedia('(prefers-color-scheme:dark)'),reduce=matchMedia('(prefers-reduced-motion:reduce)')
let entries={},follow=true,opened=true,themeChoice=['system','light','dark'].indexOf(appearance),scene=0,timer=0,until=0,tab=0,shadeMood=0,anim=0,restore=null,search='',filter='',lastDate=day
const views=['theme','cal','jour','journal','explore'],labels=['Mon ciel','Calendrier','Ce jour','Journal','Explorer']
const tone=k=>(dark?['#ee9d93','#a2c6af','#ebc984','#adc1ed']:['#f5a08e','#afcaa5','#f5da91','#a9bfe8'])[k%4]
const nowDay=()=>paris(new Date()),when=()=>day===nowDay()?new Date():E.localToUtc(day,'12:00',zone),dateName=d=>weekday[dateOf(d).getUTCDay()]+' '+dtf(d),escapeText=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const svg=(body,box='0 0 24 24',attr='')=>'<svg aria-hidden="true" viewBox="'+box+'" '+attr+'>'+body+'</svg>'
const icon=shape=>svg(shape,'0 0 24 24','width="23" height="23" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"')
const arrow=n=>icon('<path d="'+(n<0?'M15 6l-6 6 6 6':'M9 6l6 6-6 6')+'"/>')
const iconBook='<path d="M5 3h12q2 0 2 2v16H6a3 3 0 0 1-3-3V5q0-2 2-2Zm-2 15q0-3 3-3h13M8 3v12m3-8h5m-5 4h3"/>'
const btn=(action,body,cls='',name='',attr='')=>'<button type="button" class="'+cls+'" data-do="'+action+'" '+(name?'aria-label="'+escapeText(name)+'" ':'')+attr+'>'+body+'</button>'
const press=q=>'aria-pressed="'+!!q+'"',seg=(key,names,on)=>'<div class="seg">'+names.map((q,i)=>btn(key+':'+i,q,'','',press(on===i))).join('')+'</div>'
const dateHead=(title,mo=false)=>'<div class="head">'+[-1,0,1].map(n=>n?btn((mo?'month:':'date:')+n,arrow(n),'',(mo?'Mois ':'Jour ')+(n<0?'précédent':'suivant')):'<h1 class="center">'+title+'</h1>').join('')+'</div>'
const todayLink=()=>day===nowDay()?'':btn('today','Aujourd’hui','action')
const status=msg=>{$('#status').textContent=msg}
gear.innerHTML=icon('<path d="'+Array.from({length:32},(_,i)=>{let r=i%4<2?10:7.6,v=(i-.5)*Math.PI/16;return (i?'L':'M')+(12+Math.cos(v)*r)+' '+(12+Math.sin(v)*r)}).join('')+'Z"/><circle cx="12" cy="12" r="3.3"/>')
function paper(){dark=themeChoice===2||(themeChoice===0&&sys.matches);app.classList.toggle('night',dark);document.documentElement.style.colorScheme=dark?'dark':'light';document.querySelector('meta[name="theme-color"]').content=getComputedStyle(app).getPropertyValue('--paper').trim();window.ASTRA_NATIVE_UI?.postMessage?.(dark?'dark':'light')}
const clamp01=x=>Math.max(0,Math.min(x,1)),smooth=x=>{x=clamp01(x);return x*x*(3-2*x)}
let demoMoon=false,priorScene=0,skyState,frameTimer
function solarClock(d){
 return memo('clock'+d,()=>{
  const [rise,set]=sunTimes(d),peak=+A.SearchHourAngle('Sun',obs,0,midnight(d)).time.date
  return {rise,set,peak,start:+midnight(d),end:+midnight(inc(d,1))}
 })
}
function lighting(t,calendarMoon=false,calendarSun=false){
 const {rise,peak,set}=solarClock(paris(t)),hour=3600000
 const offset=t<peak?(t-peak)/(peak-rise):(t-peak)/(set-peak)
 const u=Math.max(-1,Math.min(1,offset)),height=Math.cos(u*Math.PI/2)
 const daylight=Math.min(t-rise,set-t)/hour
 const stars=smooth(-daylight/1.05),sunlight=smooth((daylight+.34)/.09)
 let bg=automatic(t)
 if(calendarMoon)bg=mix(bg,'#7662aa',.28+.18*stars)
 if(calendarSun)bg=mix(bg,'#add5fa',.20+.50*stars)
 const solarFixed=calendarSun?1-smooth((daylight+1.6)/1.6):0
 return {bg,stars:calendarSun?0:stars,warm:clamp01(1-Math.abs(daylight)/1.4),
 sunAlpha:calendarSun?1:calendarMoon?0:sunlight,
 moonAlpha:calendarMoon?1:calendarSun?0:smooth((-daylight-.20)/.09),
 sx:23*u*(1-solarFixed),sy:91+37*(1-height)-21*solarFixed+109*smooth(-daylight/.32)*(calendarSun?0:1),scale:.66+.34*height+.21*solarFixed,
 mx:calendarMoon?0:(t<peak?1:-1)*15*(1-stars),my:calendarMoon?89:89+160*smooth((daylight+1.15)/.94)}
}
function sky(){
 const clock=solarClock(day),now=performance.now()
 if(until&&now>=until){until=0;scene=priorScene}
 const preview=until>0,cycle=preview&&demoMoon
 const time=new Date(preview?(cycle?+when()+(1-(until-now)/18000)*29.53059*86400000:clock.start+(1-(until-now)/24000)*(clock.end-clock.start)):
  scene?[clock.rise+1200000,clock.peak,clock.set-1200000,clock.start+3600000][scene-1]:+when())
 const phaseTime=preview?time:when(),calendar=view==='cal'&&!preview
 let s=lighting(time,calendar&&lunar,calendar&&!lunar)
 if(cycle)s=lighting(new Date(+midnight(paris(time))+3600000),true,false)
 s.angle=A.MoonPhase(phaseTime)
 s.lit=A.Illumination('Moon',phaseTime).phase_fraction
 skyState=s
 app.style.setProperty('--sky',s.bg)
 app.classList.toggle('simulating',preview)
 let stop=$('#stopSky')
 if(preview&&!stop){
  stop=document.createElement('button');stop.id='stopSky';stop.setAttribute('aria-label','Arrêter l’aperçu du ciel')
  stop.onclick=()=>{until=0;scene=priorScene;sky();gear.focus({preventScroll:true})}
  app.appendChild(stop)
 }
 if(preview)stop.textContent=(cycle?dtf(paris(time)):hm(time))+'  ×'
 else if(stop){stop.remove();if(dlg.open&&$('#sim'))settings()}
 if($('.art'))paintSky($('.art'),s)
 clearTimeout(frameTimer)
 if(preview&&!document.hidden)frameTimer=setTimeout(sky,reduce.matches?500:40)
}
function brushSeed(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function wash(seed,r,palette){
 const random=brushSeed(seed)
 let marks=''
 for(let i=0;i<88;i++){
  const a=random()*Math.PI*2,len=Math.sqrt(random())*r*.88,x=len*Math.cos(a),y=len*Math.sin(a),w=Math.min(r-len,4+random()*17)
  marks+='<ellipse cx="0" cy="0" rx="'+w.toFixed(1)+'" ry="'+(w*(.35+.55*random())).toFixed(1)+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') rotate('+(-30+random()*30).toFixed(0)+')" fill="'+palette[i%palette.length]+'" opacity="'+(.045+random()*.15).toFixed(2)+'"/>'
 }
 return marks
}
const sunWash=wash(11,51,['#fffcd0','#e39918','#fffcce','#fffbc7','#f89d22'])
const moonWash=wash(21,62,['#ffffff','#59a2df','#faffff','#f2faff','#b5cbe6'])
function littleFace(color,angle){
 return '<g transform="translate(0 6) rotate('+angle+')" fill="none" stroke="'+color+'" stroke-linecap="round"><path stroke-width="6.4" d="M-23 -4l-.5 4M23 -3l-.2 4"/><path stroke-width="4" d="M-5 5Q-1 14 6 6"/></g>'
}
function sunDrawing(){
 const random=brushSeed(7)
 const rays=Array.from({length:18},(_,i)=>{
 const h=[28,11,15,25,9,16,24,12,22,10,26,13,16,27,11,17,20,10][i]
 const d=i%3===0?'M-6 0L-3 -8L-5 -14L1 -23L3 -11L7 -7L4 0Z':i%3===1?'M-5 0L-2 -18L2 -20L6 -3L4 0Z':'M-7 0L-6 -15L-3 -8L1 -19L4 -16L7 -3Z'
 return '<g transform="rotate('+(i*20+random()*7)+') translate(0 -61) scale(1 '+h/22+')"><path d="'+d+'" fill="'+(i%2?'#ffca4e':'#ffe77d')+'" opacity=".92"/><path d="'+d+'" transform="translate(2 2)" fill="#ffb331" opacity=".29"/></g>'
 }).join('')
 return '<g filter="url(#wetInk)">'+rays+o(0,0,52,'#f9ba49')+o(-1,-2,50,'#ffdb68')+o(2,-7,44,'#ffe889')+sunWash+'</g>'+'<g class="solarFace">'+littleFace('#ac6213',0)+'</g>'
}
function phasePath(angle,lit,r){
 const side=angle<180?1:0,dx=Math.abs(1-2*lit)*r
 return 'M0 -'+r+'A'+r+' '+r+' 0 0 '+side+' 0 '+r+(dx<.001?'L':'A'+dx+' '+r+' 0 0 '+(lit<.5?1-side:side)+' ')+'0 -'+r+'Z'
}
function moonDrawing(s){
 const cap=phasePath(s.angle,s.lit,62)
 return '<g filter="url(#wetInk)">'+o(0,0,63,'#8cafe0')+o(1,-1,61,'#849fd8')+path(cap,'#e8f8ff','none',0)+moonWash+'</g>'+littleFace('#23558a',7)
}
function lakeside(water='lakeWater'){
 const pine=(x,y,h)=>'<path transform="translate('+x+' '+y+') scale('+h/40+')" opacity=".86" d="M-1 0v-6l-12 1 5-6-2 1 6-9-5 3 6-13-2 1 5-13 4 12-1 1 5 10-4-1 7 11-3-1 5 5L1-6V0Z"/>'
 const grove=(items)=>items.map(v=>pine(...v)).join('')
 return '<defs><linearGradient id="'+water+'"  x2="0" y2="1"><stop stop-color="var(--glint,#f6bdac)"/><stop offset="1" stop-color="var(--range,#a372a3)"/></linearGradient></defs>'+
 '<path fill="var(--range,#a372a3)" d="M0 22Q14 10 24 20L41 35 60 30Q65 27 72 33L99 50 119 44Q124 41 131 46L159 56 185 60 214 51 228 54 268 30Q273 26 279 30L289 34 310 23Q315 19 321 23L352 40 360 35V70H0Z"/>'+
 '<path fill="#ffe1c1" opacity=".69" d="M248 42L273 27 289 34 280 33 274 37 270 33Z M301 28L315 20 331 29 314 25 310 28 309 25Z M48 34L65 29 85 42 65 34 62 36Z"/>'+
 '<path fill="var(--ridge,#89537c)" d="M0 27Q37 27 86 55Q104 47 153 64L199 65Q234 48 261 48Q289 46 360 25V72H0Z"/>'+
 '<path fill="url(#'+water+')" d="M0 65H360V100H0Z"/>'+
 '<g class="reflection" transform="translate(180 0)" stroke="#fff1bc" stroke-linecap="round" fill="none"><path stroke-width="2.4" d="M-8 66h17M-14 70h10m3 0h8M-10 75h25M-5 80h14m-26 0h6M-21 87h30"/><path class="shimmer" stroke-width="1.6" d="M-24 73h12m23 0h9M-21 78h8m21 0h21M-9 84h27M-5 89h23"/></g>'+
 '<g fill="var(--forest,#4c345d)"><path d="M0 48Q30 43 70 61L116 67 135 71H0ZM360 40Q322 42 277 64L237 70H360Z"/>'+grove([[2,57,34],[15,54,38],[28,55,26],[35,56,36],[44,58,18],[49,59,25],[57,63,18],[68,64,13],[79,66,19],[91,68,11],[272,67,13],[281,65,21],[296,62,18],[304,58,26],[312,55,18],[320,53,29],[330,54,42],[339,48,30],[350,47,38],[360,46,24]])+'</g>'+
 '<g fill="var(--shore,#342446)"><path d="M0 62Q43 69 57 77L105 83 126 86 158 90 177 97H201V104H0ZM360 57Q325 58 302 76L272 79 246 83 216 85 182 97H170V104H360Z"/>'+grove([[0,79,64],[16,76,71],[32,76,42],[44,80,31],[56,79,19],[307,80,28],[319,80,44],[333,74,35],[347,71,63],[357,73,53]])+'</g>'
}
function paintSky(box,s){
 const find=name=>box.querySelector('.'+name)
 const move=(name,dx,dy,k,alpha)=>{
  const obj=find(name)
  obj.style.opacity=alpha
  obj.style.transform='translateX('+dx+'%)'
  obj.firstElementChild.setAttribute('transform','translate(100 '+dy+') scale('+k+')')
 }
 move('sun',s.sx,s.sy+5,s.scale*.96,s.sunAlpha)
 // Follow the solar arc with slight perspective near the horizon.
 const gaze=-Math.sin(Math.PI*s.sx/46)
 const face=find('solarFace')
 face.setAttribute('transform','translate('+(16*gaze)+' '+(-3*Math.abs(gaze))+') rotate('+(-8*gaze)+') scale('+(1-.15*gaze*gaze)+' 1)')
 face.querySelector('path').setAttribute('transform','translate('+(3*gaze)+' 0)')
 move('moon',s.mx,s.my,1,s.moonAlpha)
 find('stars').style.opacity=s.stars
 const horizon=find('lake'),night=s.stars
 const color=(a,b,c)=>mix(mix(a,b,s.warm),c,night)
 const theme=(key,value)=>app.style.setProperty('--'+key,value)
 theme('range',color('#b1bbd3','#daa2a2','#969acb'))
 theme('ridge',color('#88a9bd','#b98289','#777eb1'))
 theme('forest',color('#5c8b95','#925b70','#536292'))
 theme('shore',color('#426576','#704960','#3d4469'))
 theme('glint',color('#fbe0bc','#ffcd88','#ebbdde'))
 theme('sparkle',night)
 const dusk=night>.54
 theme('cardSky',mix(s.bg,dusk?'#33254d':'#fff2dc',dusk?.52:.29))
 theme('cardGlow',mix(s.bg,dusk?'#6a4269':'#ffe6c0',dusk?.54:.64))
 theme('cardInk',dusk?'#fff5de':'#382442')
 theme('shine',(180+3.6*(s.sunAlpha>s.moonAlpha?s.sx:s.mx))+'px')
 theme('lit',Math.max(s.sunAlpha,s.moonAlpha*.86))
 const beam=horizon.querySelector('.reflection')
 beam.setAttribute('transform','translate('+(180+3.6*(s.sunAlpha>s.moonAlpha?s.sx:s.mx))+' 0)')
 beam.style.opacity=Math.max(s.sunAlpha,s.moonAlpha*.86)
 find('aurora').style.opacity=.22+.59*s.warm
 const moon=find('moon').firstElementChild
 const key=s.angle.toFixed(4)
 if(moon.dataset.phase!==key){moon.innerHTML=moonDrawing(s);moon.dataset.phase=key}
}
function artwork(home=false){
 const at=(x,y,shape)=>'<svg x="'+(x/3.6).toFixed(2)+'%" y="'+(y/1.9*.7).toFixed(2)+'%" overflow="visible">'+shape+'</svg>'
 const stars=[[41,48,11],[70,121,7],[274,33,10],[312,111,10],[228,19,4],[110,25,4],[267,133,5]].map(([x,y,r],j)=>at(x,y,spark(0,0,r,j%2?Y:P))).join('')+[[20,110],[90,25],[287,147],[81,75],[331,78],[24,22],[255,65],[92,115],[303,66]].map(([x,y],j)=>at(x,y,o(0,0,j%2?1.9:2.4,j%2?P:Y,I,1.1))).join('')
 const artbox=svg('<defs><linearGradient id="lueur" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffe2c9" stop-opacity="0"/><stop offset=".7" stop-color="#ffe2c9"/><stop offset="1" stop-color="#ffe2c9" stop-opacity="0"/></linearGradient></defs><rect width="360" height="200" fill="url(#lueur)"/>','0 0 360 200','class="aurora" preserveAspectRatio="none"')+
 '<svg class="stars" aria-hidden="true">'+stars+'</svg>'+
 svg('<g></g>','0 0 200 200','class="disc moon"')+
 svg('<g>'+sunDrawing()+'</g>','0 0 200 200','class="disc sun"')+
 svg(lakeside(),'0 0 360 100','class="lake" preserveAspectRatio="none"')
 return home?btn('sky',artbox,'art',opened?'Replier le ciel':'Déployer le ciel','aria-expanded="'+opened+'"'):'<div class="art" aria-hidden="true">'+artbox+'</div>'
}
function nextSign(body,from){
 let sign=t=>Math.floor(E.mod(E.longitude(body,new Date(t)))/30),a=sign(+from)
 return memo('next'+body+day+a,()=>{let l=+from,r=l;do{l=r;r+=6*3600000}while(sign(r)===a)
  while(r-l>1){let m=(l+r)/2;if(sign(m)===a)l=m;else r=m}
  let at=new Date(r);return signAt(E.longitude(body,at))+' · '+dtf(paris(at))+' à '+lunarHour({at})})
}
function arc(time,body='Moon'){
 const sun=body==='Sun'
 let cycle=memo('arc'+body+day,()=>{
 let t=midnight(day),events=[]
 for(let i=-1;i<2;i++){
 let start=midnight(inc(day,i)),rise=A.SearchRiseSet(body,obs,1,start,1.3)?.date
 if(!rise||paris(rise)!==inc(day,i))continue
 let peak=A.SearchHourAngle(body,obs,0,rise).time.date,set=A.SearchRiseSet(body,obs,-1,rise,1.3)?.date
 if(set)events.push([rise,peak,set])}
 return events})
 let [rise,peak,set]=cycle.find(([a,,b])=>time>=a&&time<=b)||cycle.find(([a,b])=>paris(a)===day||paris(b)===day)||cycle[0]
 let f=Math.max(0,Math.min(1,(time-rise)/(set-rise))),k=(peak-rise)/(set-rise),xx=u=>28+244*u,yy=u=>61-44*(1-((u-k)/(u<k?k:1-k))**2),x=xx(f),y=yy(f)
 let curve='M28 61 Q'+xx(k/2)+' 17 '+xx(k)+' 17 Q'+xx((k+1)/2)+' 17 272 61'
 let below=time<rise||time>set,label=['Lever',sun?'Midi solaire':'Culmination','Coucher'],stamps=[rise,peak,set].map(d=>hm(d)+(paris(d)===day?'':paris(d)<day?' −1 j':' +1 j'))
 let lum=phasePath(A.MoonPhase(time),A.Illumination('Moon',time).phase_fraction,11)
 let disk=(u,v)=>'<g transform="translate('+u+' '+v+')"'+(below?' opacity=".4"':'')+'>'+(sun?o(0,0,12,Y,'var(--fg)',1.55):o(0,0,12,I,'var(--fg)',1.55)+path(lum,Y,I,0))+'</g>'
 return '<div class="arc" role="group" aria-label="'+(sun?'Passage du Soleil':'Passage de la Lune')+(below?' · sous l’horizon':'')+'">'+svg('<defs><clipPath id="progress"><rect width="'+x+'" height="70"/></clipPath></defs>'+Array.from({length:11},(_,i)=>path('M'+xx((i+1)/12)+' 61V'+yy((i+1)/12),'none','var(--rule)',1)).join('')+path('M28 61H272','none','var(--line)',1)+path(curve,'none','var(--line)',1.7).replace('/>',' stroke-dasharray="3 4"/>')+'<g clip-path="url(#progress)">'+path(curve,'none','var(--fg)',2.1)+'</g>'+[0,1].map(i=>o(xx(i),61,4,R,'var(--fg)',1.6)).join('')+disk(x,y),'0 0 300 77','preserveAspectRatio="xMidYMid meet"')+'<div class="times">'+label.map((v,i)=>'<div><small>'+v+'</small>'+stamps[i]+'</div>').join('')+'</div></div>'
}
function faces(){
 let e=entries[day]||{}
 return '<div class="faces" role="group" aria-label="Humeur">'+levels.map(n=>btn('mood:'+n,face(n,e.mood===n?e.shade:null)+'<span>'+moods[n]+'</span>','',moods[n],press(n===e.mood))).join('')+'</div>'
}
function strip(){
 let mon=inc(day,-((dateOf(day).getUTCDay()+6)%7))
 return '<div class="week">'+Array.from({length:7},(_,i)=>{let d=inc(mon,i);return btn('day:'+d,'<small>'+'LMMJVSD'[i]+'</small> <b>'+(+d.slice(-2))+'</b>',(day===d?'pick ':'')+(d===nowDay()?'today':''),'LMMJVSD'[i]+' '+(+d.slice(-2))+' · '+dateName(d),press(day===d))}).join('')+'</div>'
}
function natalAdj(q){return q==='Moon'||q==='Venus'?' natale':' natal'}
function reading(p,v){
 const A=v.kind[0]
 if(p===v.q){
  const of={Sun:'de l’identité',Moon:'des émotions',Mercury:'de la pensée',Venus:'de l’affection',Mars:'de l’élan',Jupiter:'de l’expansion',Saturn:'du cadre',Uranus:'du changement',Neptune:'de l’imaginaire',Pluto:'de la transformation'}[p]
  return A===0?'un nouveau cycle '+of+' commence.':'une étape dans le cycle '+of+'.'
 }
 const verb=p==='Moon'?{0:'se mêlent à',60:'trouvent un appui dans',90:'mettent sous tension',120:'s’accordent avec',180:'font face à'}[A]:v.kind[3]
 return (THEMES[p]+' '+verb+' '+THEMES[v.q]+'.').replace(' à les ',' aux ').replace(' à le ',' au ')
}
function dayAspects(date){
 return memo('asp'+date,()=>{
  const from=+midnight(date),to=+midnight(inc(date,1)),out=[]
  const gap=(a,b,angle,t)=>E.mod(E.longitude(a,new Date(t))-E.longitude(b,new Date(t))-angle+180)-180
  const kinds=[[0,'☌','conjonction'],[60,'⚹','sextile'],[90,'□','carré'],[120,'△','trigone'],[180,'☍','opposition'],[240,'△','trigone'],[270,'□','carré'],[300,'⚹','sextile']]
  const times=[];for(let t=from;t<to;t+=3600000)times.push(t);times.push(to)
  const lon=planets.map(p=>times.map(t=>E.longitude(p,new Date(t))))
  for(let i=0;i<planets.length;i++)for(let j=i+1;j<planets.length;j++)for(let [angle,symbol,name] of kinds){
   for(let n=1;n<times.length;n++){
    let x=E.mod(lon[i][n-1]-lon[j][n-1]-angle+180)-180,y=E.mod(lon[i][n]-lon[j][n]-angle+180)-180
    if((x<0)===(y<0)||Math.abs(x-y)>180)continue
    let l=times[n-1],r=times[n]
    while(r-l>10){let mid=(l+r)/2;if((gap(planets[i],planets[j],angle,mid)<0)===(x<0))l=mid;else r=mid}
    out.push({a:planets[i],b:planets[j],symbol,name,at:r})
   }
  }
  return out.sort((p,q)=>p.at-q.at)
 })
}
const ASPECTS=[[0,'☌','conjonction','se mêle à'],[60,'⚹','sextile','trouve un appui dans'],[90,'□','carré','met sous tension'],[120,'△','trigone','s’accorde avec'],[180,'☍','opposition','fait face à']]
const EXPLAIN={conjonction:'Les deux points sont au même endroit du zodiaque.',sextile:'Angle de 60° : une occasion qui demande un petit effort.','carré':'Angle de 90° : une tension qui pousse à agir.',trigone:'Angle de 120° : les énergies circulent facilement.',opposition:'Angle de 180° : deux besoins à équilibrer.'}
const THEMES={Sun:'l’identité',Moon:'les émotions',Mercury:'la pensée',Venus:'l’affection',Mars:'l’élan',Jupiter:'l’expansion',Saturn:'le cadre',Uranus:'le changement',Neptune:'l’imaginaire',Pluto:'la transformation'}
const wrap=x=>E.mod(x+180)-180,lonAt=(p,t)=>E.longitude(p,new Date(t))
function measure(p,other,t){
 let d=wrap(lonAt(p,t)-other(t)),kind=ASPECTS.reduce((m,k)=>Math.abs(Math.abs(d)-k[0])<Math.abs(Math.abs(d)-m[0])?k:m)
 return {kind,orb:Math.abs(Math.abs(d)-kind[0]),side:d<0?-1:1}
}
function exactAt(p,other,m,t){
 let f=x=>wrap(lonAt(p,x)-other(x)-m.side*m.kind[0]),step=p==='Moon'?21600000:86400000,now=f(t)
 for(let n=1;n<=60;n++)for(let dir of [1,-1]){
  let x=t+dir*n*step,y=t+dir*(n-1)*step,fx=f(x),fy=f(y)
  if((fx<0)!==(fy<0)&&Math.abs(fx-fy)<180){let l=Math.min(x,y),r=Math.max(x,y),neg=f(l)<0;while(r-l>10){let c=(l+r)/2;if((f(c)<0)===neg)l=c;else r=c}return r}
 }
 return null
}
const natalPoints=()=>planets.filter(p=>!(profile?.unknown&&p==='Moon'))
function skyActive(p,t){return planets.filter(q=>q!==p).map(q=>{let other=x=>lonAt(q,x);return {q,other,...measure(p,other,t)}}).filter(v=>v.orb<=3).sort((a,b)=>a.orb-b.orb)}
function transits(p,t){return natalPoints().map(q=>{let other=()=>chart.positions[q];return {q,other,...measure(p,other,t)}}).filter(v=>v.orb<=1).sort((a,b)=>a.orb-b.orb)}
function aspectCard(p,v,t,mine){
 let at=exactAt(p,v.other,v,t),later=measure(p,v.other,t+3600000).orb,min=Math.round(v.orb*60)
 let state=min<=1?'Aspect exact':later<v.orb?'Se rapproche de l’exactitude':'S’éloigne de l’exactitude'
 let when_=at?'Exact le '+dtf(paris(new Date(at)))+' à '+hm(new Date(at).toISOString()):'Exactitude hors des 60 jours'
 let house=mine&&!profile?.unknown?' · Maison '+roman[E.houseOf(chart.positions[v.q],chart.houses.cusps)-1]:''
 return '<div class="sep"><h3>'+v.kind[1]+'\uFE0E '+titles[p]+' '+v.kind[2]+' '+(mine?'· '+titles[v.q]+natalAdj(v.q):titles[v.q])+'</h3><small>Écart '+Math.floor(min/60)+'°'+pad(min%60)+'′ · '+state+'<br>'+when_+house+'</small>'+(mine?'<p class="gap">Lecture symbolique : '+reading(p,v)+'</p>':'')+'<details><summary>Comprendre</summary><p>Angle de '+v.kind[0]+'°. '+EXPLAIN[v.kind[2]]+'</p></details></div>'
}
function astroPanel(i){
 const p=planets[i],t=+when(),sky=skyActive(p,t),me=transits(p,t),who=profile?'Pour moi':'Profil d’exemple'
 const later=dayAspects(day).filter(v=>(v.a===p||v.b===p)&&!sky.some(k=>k.q===(v.a===p?v.b:v.a)))
 popup(glyphs[i]+'\uFE0E '+titles[p]+' en '+signAt(E.longitude(p,when())),
  '<h3 class="sep who">● Dans le ciel</h3>'+(sky.map(v=>aspectCard(p,v,t,false)).join('')+later.map(v=>'<p class="gap">'+v.symbol+'\uFE0E '+titles[v.a]+' '+v.name+' '+titles[v.b]+' · exact à '+hm(new Date(v.at).toISOString())+'</p>').join('')||'<p class="muted">Aucun aspect à moins de 3°.</p>')+
  '<h3 class="sep who">◆ '+who+'</h3>'+(me.map(v=>aspectCard(p,v,t,true)).join('')||'<p class="muted">Aucun transit à moins de 1°.</p>')+(profile?.unknown?'<p class="muted gap">Heure inconnue : Lune natale et maisons exclues.</p>':''))
}
const MARK={'☌':'<circle cx="4.5" cy="7.5" r="2.6"/><path d="M6.4 5.6 10 2"/>','⚹':'<path d="M6 1.5v9M2.1 3.75l7.8 4.5M9.9 3.75 2.1 8.25"/>','□':'<path d="M2.5 2.5h7v7h-7z"/>','△':'<path d="M6 2 10.3 9.5H1.7Z"/>','☍':'<circle cx="3.3" cy="8.7" r="1.9"/><circle cx="8.7" cy="3.3" r="1.9"/><path d="m4.7 7.3 2.6-2.6"/>'}
const mark=s=>'<svg class="mark" aria-hidden="true" viewBox="0 0 12 12">'+MARK[s]+'</svg>'
const dailyWords=['','Initiative','Écoute','Expression','Structure','Liberté','Harmonie','Introspection','Ambition','Accomplissement']
const dailyTips=['','Lance un projet qui te tente.','Écoute sans préparer ta réponse.','Donne forme à une idée.','Avance une tâche à la fois.','Change un détail de ta routine.','Prends du temps pour un proche.','Accorde-toi un moment de silence.','Choisis un objectif concret.','Termine ce que tu as commencé.']
function dailyNumbers(d,birth){
 const [y,m,j]=d.split('-').map(Number),[,bm,bj]=birth.split('-').map(Number)
 const root=n=>1+(n-1)%9
 const year=root(bm+bj+y),month=root(year+m)
 return [root(month+j),month,year]
}
function numScape(n){
 const ink='#402746',cream='#fff4d6',peach='#ffaf91',gold='#ffd379',blue='#92cde1',lilac='#c5afea',mint='#91d7b1',pink='#f388a4'
 const shape=(d,c='none')=>'<path d="'+d+'" fill="'+c+'"/>'
 const orb=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
 const star=(x,y,k=1)=>'<g transform="translate('+x+' '+y+') scale('+k+')">'+shape('M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9Z',gold)+'</g>'
 const wave=(c,y,h)=>'<path fill="'+c+'" d="M-5 '+y+'q30 '+(-h)+' 60 0t60 0t60 0t60 0t60 0t60 0V30H-5Z"/>'
 let base=wave('var(--range)',8,9)+wave('var(--ridge)',14,7)+wave('var(--forest)',20,9),art
 switch(n){
 case 1:
  art=shape('M38 43Q16 49 9 23Q36 20 38 43Z',mint)+shape('M39 36Q35 10 66 8Q65 34 39 36Z',mint)+shape('M21 32Q41 44 39 60M39 46Q37 33 54 19')+shape('M12 65Q37 46 66 65Z',peach)+star(23,12,.82)+star(60,47,.65);break
 case 2:
  art=shape('M28 56L24 63Q39 70 54 63L50 56',peach)+shape('M33 59C26 51 3 48 10 33Q7 21 21 20Q25 10 34 15Q42 7 50 17Q62 14 65 28Q76 35 65 45L47 59Z',pink)+shape('M35 57Q13 24 21 20Q25 10 34 15Q32 37 39 57M43 58Q48 21 50 17Q62 14 65 28Q55 34 46 57',peach)+orb(40,54,9,cream)+star(64,12,.72);break
 case 3:
  art=shape('M19 54C15 39 27 9 68 8Q66 27 56 34L47 36 54 39Q43 54 19 54Z',lilac)+shape('M19 54Q31 33 68 8Q65 26 56 34L47 36 54 39Q43 54 19 54Z',cream)+shape('M11 68Q22 45 52 21M28 43L30 31M37 34L46 32')+star(17,19)+orb(57,57,3.8,pink);break
 case 4:
  art=shape('M12 65V38A27 27 0 0 1 66 38V65H49V38A10 10 0 0 0 29 38V65Z',peach)+shape('M12 38H29M49 38H66M12 51H29M49 51H66M19 20L32 32M59 20L46 32M8 65H33M45 65H70')+shape('M31 11H47L44 29H34Z',gold)+star(39,47,.85);break
 case 5:
  base=wave(cream,7,5)+wave(blue,10,6)+wave('#5489ae',17,7)+wave('#4f5384',23,6)
  art=shape('M37 37Q37 15 57 7L51 31Z',lilac)+shape('M28 42Q21 27 7 17Q29 15 43 32Q57 19 64 29L73 31 64 35Q57 50 39 50L14 68 21 52 4 54Z',blue)+shape('M29 44Q46 46 52 37L64 35Q57 50 39 50L14 68Z',cream)+shape('M64 29L73 31 64 35Z',gold)+orb(58,30,1.3,ink)+star(62,55,.8);break
 case 6:
  art=shape('M39 21V61M14 30Q28 30 39 24Q50 30 64 30M14 30L3 49H25ZM64 30L53 49H75Z')+shape('M3 49A11 10 0 0 0 25 49ZM53 49A11 10 0 0 0 75 49Z',peach)+shape('M22 66Q39 51 56 66Z',lilac)+star(39,16,1.18);break
 case 7:
  base=wave(lilac,8,7)+wave('#8873b3',15,6)+wave('#544e82',22,7)
  art=shape('M44 9A25 25 0 1 0 62 47Q28 52 44 9Z',cream)+shape('M22 32q2 5 7 3M18 62H55M29 68H43')+star(53,29,1.12)+star(66,13,.55)+orb(23,42,2.1,peach);break
 case 8:
  base='<path fill="var(--ridge)" d="M0 13L46 4 82 16 132 7 190 17 232 5 278 13 320 7V28H0Z"/>'+wave('var(--forest)',21,8)
  art=shape('M44 30V6L66 12 44 20',pink)+shape('M6 65L25 35 36 50 44 28 72 65Z',lilac)+shape('M20 65L44 28 72 65Z',blue)+shape('M32 47L44 28 58 47 48 43 44 49 39 43Z',cream)+star(19,17,.92);break
 case 9:
  art=shape('M38 68Q15 70 8 49Q32 50 38 68ZM40 68Q48 49 70 49Q64 68 40 68Z',mint)+Array.from({length:8},(_,j)=>'<ellipse cx="39" cy="21" rx="9" ry="14" transform="rotate('+45*j+' 39 35)" fill="'+(j%2?peach:pink)+'"/>').join('')+orb(39,35,15,gold)+star(39,35,1.16)
 }
 return '<svg aria-hidden="true" class="meaningBase" viewBox="0 0 320 26" preserveAspectRatio="none">'+base+'</svg><svg class="meaningArt" aria-hidden="true" viewBox="0 0 78 78"><g stroke="'+ink+'" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">'+art+'</g></svg>'
}
function numberPanel(){
 const [n]=dailyNumbers(day,profile?.date||EXAMPLE.date)
 return btn('dailyNum',numScape(n)+seal(0,n)+'<span><small>Numérologie'+(profile?'':' · Exemple')+'</small><b class="'+(n===9?'longWord':'')+'">'+dailyWords[n]+'</b></span>'+arrow(1),'dailyNumber','Numérologie du jour · '+n+' · '+dailyWords[n]+(profile?'':' · Exemple'))
}
function numberView(index){
 const birth=profile?.date||EXAMPLE.date,values=dailyNumbers(day,birth),n=values[index]
 const [y,m,d]=day.split('-').map(Number),[,bm,bd]=birth.split('-').map(Number)
 const time=[d+' '+dateOf(day).toLocaleDateString('fr-FR',{month:'long',timeZone:'UTC'}),dateOf(day).toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}),y][index]
 return '<div class="numVista" aria-live="polite">'+numScape(n)+'<small>'+time+(profile?'':' · Exemple')+'</small>'+seal(0,n)+'<b><span class="sr">'+n+' · </span>'+dailyWords[n]+'</b><p>'+dailyTips[n]+'</p></div><div class="numFoot"><details><summary>Calcul</summary><p>'+['Année · '+bd+' + '+bm+' + '+y+' → '+values[2],'Mois · '+values[2]+' + '+m+' → '+values[1],'Jour · '+values[1]+' + '+d+' → '+values[0]].slice(0,3-index).join('<br>')+'</p><p>À chaque étape, additionne les chiffres jusqu’à obtenir un seul chiffre.</p></details>'+(!profile?btn('dailyBirth','Ma date de naissance','action'):'')+'</div>'
}
function showNumbers(){
 popup('Numérologie','<div class="seg cycles">'+['Jour','Mois','Année'].map((v,i)=>btn('numCycle:'+i,v,'','',press(!i))).join('')+'</div><div id="numberView">'+numberView(0)+'</div>')
}
function homeBody(){
 let t0=when(),m=signAt(E.longitude('Moon',t0)),ph=['Nouvelle lune','Premier croissant','Premier quartier','Gibbeuse croissante','Pleine lune','Gibbeuse décroissante','Dernier quartier','Dernier croissant'][Math.round(A.MoonPhase(t0)/45)%8],ch=memo('ch'+day,()=>[moonPassage(day)].filter(Boolean))[0]
 let desc=ph+' · '+Math.round(100*A.Illumination('Moon',t0).phase_fraction)+' % éclairée'
 let events=dayAspects(day),mineCount=0,map=planets.map((k,i)=>{let l=E.longitude(k,t0),me=transits(k,+t0),all=[...me.map(v=>({me:1,s:v.kind[1],label:titles[k]+' '+v.kind[2]+' '+titles[v.q]+natalAdj(v.q)})),...events.filter(v=>v.a===k||v.b===k).map(v=>({s:v.symbol,label:titles[v.a]+' '+v.name+' '+titles[v.b]+' à '+hm(new Date(v.at).toISOString())}))];mineCount+=me.length;let dots=all.length?'<span class="aspDots">'+(all.length>3?all.slice(0,2):all).map(v=>'<i'+(v.me?' class="me"':'')+' role="img" aria-label="'+v.label+'" title="'+v.label+'">'+mark(v.s)+'</i>').join('')+(all.length>3?'<i class="more" role="img" aria-label="'+(all.length-2)+' autres aspects">+'+(all.length-2)+'</i>':'')+'</span>':'';return btn('ciel:'+i,dots+svg(o(18,18,16,tone(Math.floor(l/30)),I,1.5)+glyph(18,24,glyphs[i],20,I),'0 0 36 36')+titles[k]+'<small>'+signAt(l)+'</small>','astro')}).join('')
 let e=entries[day],detail=e?.mood?choiceName(e)||moods[e.mood]:'Mon humeur'
 return artwork(true)+'<div class="skybox" aria-hidden="'+!opened+'"><div class="center"><h2>'+(day===nowDay()?'Le ciel maintenant':'Le ciel à midi')+'</h2><p class="evCount">'+(events.length?events.length+(events.length>1?' aspects exacts':' aspect exact'):'Aucun aspect exact')+(day===nowDay()?' aujourd’hui':' ce jour')+'</p><div class="skygrid">'+map+'</div><p class="legend"><span><i aria-hidden="true"></i>Ciel, exact ce jour</span><span><i class="me" aria-hidden="true"></i>'+(profile?'Pour moi':'Profil d’exemple')+' · '+mineCount+'</span></p></div></div><section class="sheet">'+btn('sky',dateName(day),'grip',(opened?'Replier':'Déployer')+' le ciel · '+dateName(day),'aria-expanded="'+opened+'"')+'<div class="center"><h1 class="jourTitle">'+'Lune en '+m+'</h1><p class="muted gap phase">'+desc+'</p></div>'+strip()+arc(t0)+'<div class="events">'+'Ensuite : '+nextSign('Moon',t0)+'</div>'+numberPanel()+'<div class="bar"><div class="between"><h2>'+detail+'</h2>'+btn('go:journal','Journal'+arrow(1),'action','Ouvrir mon journal')+'</div>'+faces()+'</div></section>'
}


function moonPassage(date){
 return memo('lunarEvent'+date,()=>{
  const from=+midnight(date),to=+midnight(inc(date,1))
  const at=t=>Math.floor(E.mod(E.longitude('Moon',new Date(t)))/30)
  const a=at(from),b=at(to-1)
  if(a===b)return null
  let l=from,r=to-1
  while(r-l>1){let mid=Math.floor((l+r)/2);if(at(mid)===a)l=mid;else r=mid}
  return {at:new Date(r).toISOString(),fromIndex:a,toIndex:b,fromSign:sig[a],toSign:sig[b]}
 })
}
function lunarHour(ch){
 let time=+new Date(ch.at)
 return hm(Math.min(+midnight(inc(paris(new Date(time)),1))-1,Math.round(time/60000)*60000))
}
function lunarSummary(d,instant){
 let event=moonPassage(d)
 if(!event)for(let n=1;n<=4&&!event;n++)event=moonPassage(inc(d,n))
 if(!event)return 'Lune en '+signAt(E.longitude('Moon',instant))
 let actualDate=paris(new Date(event.at)),short=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',timeZone:zone}).format(dateOf(actualDate))
 return event.fromSign+' → '+event.toSign+' · '+short+' à '+lunarHour(event)
}
const hmParts=new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
// Keep both rounded ends clear, including the last segment without an ingress.
function tabLeft(start,end,width,size){
 const curve=width*28/700
 const left=Math.max(curve,start*width/700)
 const right=Math.min(width-curve,end*width/700)
 const gap=end===700&&start>0?size:2
 return right-left>=size+gap?right-size:null
}
function fitCalendarTabs(){
 const grid=page.querySelector('.monthgrid'),band=grid?.querySelector('.band')
 if(!band)return
 const width=band.getBoundingClientRect().width
 const size=parseFloat(getComputedStyle(band).getPropertyValue('--tab-size'))
 for(const el of grid.querySelectorAll('.periodSign')){
  const left=tabLeft(+el.dataset.start,+el.dataset.end,width,size)
  el.classList.toggle('fits',left!==null)
  if(left!==null)el.style.left=left+'px'
 }
}
function calendar(){
 let data=month(day),cells=lunar?lunaGrid(data):data.entries,body=lunar?'Moon':'Sun'
 const peach=dark?'#efa298':'#ffc2ae',sage=dark?'#a2c6af':'#c6dfba',paint=k=>[peach,sage,dark?'#efcb8d':'#f8e29e',dark?'#b0c5ee':'#b9d1ef'][k%4]
 let changes=cells.filter(c=>!c.outside&&c.change).map(c=>c.change)
 let instant=when(),active=signAt(E.longitude(body,instant)),next=changes.find(c=>paris(new Date(c.at))===day)||changes.find(c=>new Date(c.at)>when())||changes.at(-1)
 let ev=lunar?lunarSummary(day,instant):next?'Entrée en '+next.toSign+' · '+dtf(paris(new Date(next.at))).split(' ')[0]+' '+['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'][+day.slice(5,7)-1]+' à '+hm(next.at):active
 let phaseName=q=>['Nouvelle lune','Premier quartier','Pleine lune','Dernier quartier'][q]
 let details=[],cut=+midnight(data.first),end=+midnight(inc(data.first,data.days)),from=cut,sign=Math.floor(E.longitude(body,new Date(cut))/30)
 for(let change of [...changes,{at:end}]){let to=+new Date(change.at);details.push(sig[sign]+' '+Math.round(100*(to-from)/(end-cut))+' %');sign=change.toIndex;from=to}
 function cutoff(ev){
  const local=hmParts.formatToParts(new Date(ev.at)),num=name=>+local.find(v=>v.type===name).value
  return (num('hour')*3600+num('minute')*60+num('second'))/86400
 }
 function band(week,n){
  let x=0,stops=[],k=week[0].change?.fromIndex??week[0].k
  week.forEach((c,j)=>{
   if(!c.change)return
   let lo=+midnight(c.date),hi=+midnight(inc(c.date,1))
   let edge=(j+(lunar?cutoff(c.change):(+new Date(c.change.at)-lo)/(hi-lo)))*100
   stops.push([x,edge,k]);x=edge;k=c.change.toIndex
  })
  stops.push([x,700,k])
  // Align each ingress with the end of its color band.
  // A week boundary does not end a transit.
  const ends=stops.slice(0,n===data.rows-1?stops.length:-1).filter(([a,b])=>b>a)
  const signs=ends.map(([start,edge,sign])=>{
   const cap=path('M1 28V11A11 10 0 0 1 23 11V28Z',paint(sign),I,1.35)
   return svg(cap+glyph(12,17.4,zod[sign],17,I),'0 0 24 28','class="periodSign" data-sign="'+sig[sign]+'" data-start="'+start+'" data-end="'+edge+'"')
  }).join('')
  let id='row'+n
  const fill=svg('<defs><clipPath id="'+id+'"><rect x="2" y="2" width="696" height="56" rx="28"/></clipPath></defs><g clip-path="url(#'+id+')">'+stops.map(([a,b,k],i)=>'<rect x="'+a+'" y="0" height="60" width="'+(b-a+1)+'" fill="'+paint(k)+'"/>'+(i?path('M'+a+' 0V8M'+a+' 52V60','none',I,2.4):'')).join('')+'</g><rect x="2" y="2" width="696" height="56" rx="28" fill="none" stroke="'+(dark?'#fff5e0':I)+'" stroke-width="2.8"/>','0 0 700 60','class="bandFill" preserveAspectRatio="none"')
  return '<div class="band" aria-hidden="true">'+fill+signs+'</div>'
 }
 function cell(c){
  let d=c.date,e=entries[d],v=e?.mood,ph=phaseName(c.phase),k=lunar?(d===nowDay()?Math.floor(E.mod(E.longitude('Moon',new Date()))/30):c.k):(c.change?.toIndex??c.k)
  let marker=ph?svg(o(7,7,5.7,c.phase===2?Y:I,I,1.45)+(c.phase===1||c.phase===3?path('M7 1.8A5.2 5.2 0 0 '+(c.phase===1?1:0)+' 7 12.2Z',Y,I,0):''),'0 0 14 14','class="phaseSpot"'):''
  let line='<b>'+(+d.slice(-2))+'</b>'+marker
  return btn('day:'+d,line+(v?face(v,e.shade):'')+(e?.note?'<i class="dot"></i>':''),[d===day?'pick':'',d===nowDay()?'today':'',c.outside?'outside':'',marker?'marked':''].join(' '),[dateName(d),lunar?(d===nowDay()?'Maintenant':'À midi')+' en '+sig[k]:'',c.change?c.change.fromSign+' vers '+c.change.toSign+' à '+(lunar?lunarHour(c.change):hm(c.change.at)):lunar?'':sig[k],v?expressionLabel(e):'',ph,e?.note?'Note':''].filter(Boolean).join(' · '),press(d===day))
 }
 let list=Array.from({length:data.rows},(_,i)=>{let week=cells.slice(i*7,i*7+7);return '<div class="weekline">'+band(week,i)+week.map(cell).join('')+'</div>'}).join('')
 let chosen=entries[day],summary=chosen?.mood?expressionLabel(chosen):chosen?.note?'Lire ma note':chosen?.mirrors?.length?'Heures miroirs · '+chosen.mirrors[0]:chosen?.numbers?'Nombres · '+Object.keys(chosen.numbers)[0]:'Ajouter une humeur'
 let detail=lunar?(day===nowDay()?dtf(day):new Intl.DateTimeFormat('fr-FR',{timeZone:zone,day:'numeric',month:'short'}).format(dateOf(day))+' à midi')+' · Lune en '+active:dtf(day)+' · Soleil en '+active
 return artwork()+'<section class="sheet">'+dateHead(cap(monthNames[+day.slice(5,7)-1])+' '+day.slice(0,4),true)+
 '<div class="center eventLine">'+ev+'</div><div class="monthgrid" role="group" aria-label="'+details.join(', ')+'"><div class="weeknames">'+'LMMJVSD'.split('').map(l=>'<span class="dow">'+l+'</span>').join('')+'</div>'+list+'</div>'+seg('lunar',['Soleil','Lune'],+lunar)+
 '<div class="dateDetail">'+btn('go:jour',detail,'dateTitle',detail+' · Voir le jour')+todayLink()+'</div>'+
 btn('go:journal',landscape(0)+'<span>'+(chosen?.mood?face(chosen.mood,chosen.shade):icon(iconBook))+summary+'</span>'+arrow(1),'readJournal',summary+' · Journal du '+dtf(day))+'</section>'
}
const validNumber=k=>typeof k==='string'&&/^[0-9]+$/.test(k)
function normalizeHour(value){
 if(typeof value!=='string')return ''
 const m=value.trim().match(/^([01]?[0-9]|2[0-3]):?([0-5][0-9])$/)
 return m?m[1].padStart(2,'0')+':'+m[2]:''
}
function numberKeys(e){return Object.keys(e.numbers||{}).filter(validNumber)}
function numberText(e){
 return numberKeys(e).map(k=>k+(e.numbers[k]>1?' × '+e.numbers[k]:'')).join(' · ')
}
function observationPicker(kind){
 const time=kind==='mirrors',e=entries[day]||{}
 const rows=time?(e.mirrors||[]).map((h,i)=>'<div class="countLine timeLine"><b>'+h+'</b>'+btn('removeHour:'+i,'Retirer','','Retirer '+h)+'</div>'):numberKeys(e).map(k=>'<div class="countLine"><b>'+k+'</b>'+btn('subtractNumber:'+k,'−','','Retirer une observation de '+k)+'<output aria-label="Observations de '+k+'">'+e.numbers[k]+'</output>'+btn('addNumber:'+k,'+','','Ajouter une observation de '+k)+'</div>')
 const label=time?'Heure (HH:MM)':'Nombre'
 popup(time?'Heures miroirs':'Nombres récurrents','<form class="freeEntry" data-kind="'+kind+'"><input autofocus required inputmode="numeric" autocomplete="off" aria-label="'+label+'" placeholder="'+(time?'HH:MM':'Nombre')+'"><button type="submit">Ajouter</button></form><div class="countList">'+rows.join('')+'</div>'+btn('close','Terminé','solid'))
 dlg.querySelector('input').focus({preventScroll:true})
}
function recordObservation(kind,value){
 if(kind==='mirrors'){
  const hour=normalizeHour(value),hours=entries[day]?.mirrors||[]
  if(!hour)return 'Saisis une heure de 00:00 à 23:59, avec ou sans les deux-points.'
  if(hours.includes(hour))return 'Cette heure est déjà notée pour cette journée.'
  save({mirrors:[...hours,hour].sort()})
 }else{
  if(!validNumber(value))return 'Saisis uniquement des chiffres.'
  changeNumber(value,1)
 }
 return ''
}
function changeNumber(k,delta){
 const numbers={...entries[day]?.numbers}
 const count=Math.max(0,(numbers[k]||0)+delta)
 if(count)numbers[k]=count
 else delete numbers[k]
 save({numbers:count||Object.keys(numbers).length?numbers:undefined})
 return count
}
let freqPeriod=1
function frequencies(period,today){
 const start=period===2?'':inc(today,period===0?-6:-29)
 const hours={},numbers={}
 for(const [d,e] of Object.entries(entries)){
  if(d<start||d>today)continue
  for(const h of e.mirrors||[])hours[h]=(hours[h]||0)+1
  for(const [k,n] of Object.entries(e.numbers||{}))numbers[k]=(numbers[k]||0)+n
 }
 return [hours,numbers]
}
function freqBlock(title,counts){
 const pairs=Object.entries(counts).sort(([a,x],[b,y])=>y-x||a.localeCompare(b))
 const rows=pairs.map(([k,n])=>'<div class="freqLine"><span>'+k+'</span><i aria-hidden="true"><b style="width:'+100*n/pairs[0][1]+'%"></b></i><strong>'+n+' fois</strong></div>')
 return '<h3 class="gap">'+title+'</h3>'+(rows.length?rows.slice(0,5).join('')+(rows.length>5?'<details><summary class="freqMore">Voir les autres ('+(rows.length-5)+')</summary>'+rows.slice(5).join('')+'</details>':''):'<p class="muted gap">Aucune observation sur cette période.</p>')
}
function frequencyPanel(){
 const [hours,numbers]=frequencies(freqPeriod,nowDay())
 return [['Heures miroirs',hours],['Nombres récurrents',numbers]].map(([title,counts])=>'<div class="freqSection">'+freqBlock(title,counts)+'</div>').join('')
}
function themePicker(filtering){
 const tags=entries[day]?.tags||[]
 popup(filtering?'Filtrer par thème':'Thèmes de la journée','<div class="wrap">'+Object.keys(themes).map(k=>btn((filtering?'filter:':'tag:')+k,themes[k],'','',press(filtering?filter===k:tags.includes(k)))).join('')+'</div>'+btn('close','Terminé','solid'))
}
function logPanel(){
 const e=entries[day]||{},selected=e.mood,tags=(e.tags||[]).map(k=>themes[k]).join(' · ')
 const observation=(action,title,shape,value)=>btn(action,landscape(action==='numbers'?1:0)+'<span class="between">'+icon(shape)+'<b aria-hidden="true">'+(value?'›':'+')+'</b></span>'+title+(value?'<small>'+value+'</small>':''),'',title+(value?' · '+value:' · Ajouter'))
 return '<div class="between"><h2>'+(selected?choiceName(e)||moods[selected]:'Comment ça va ?')+'</h2>'+btn('nuance','Nuancer','action')+'</div>'+faces()+
 '<div class="jEnergy"><h3>Énergie</h3>'+seg('energy',['Basse','Moyenne','Haute'],e.energy)+'</div>'+
 '<div class="jNote"><div class="between"><label for="note">Ma journée</label>'+btn('jTags',tags||'+ Thèmes','action','Thèmes de la journée'+(tags?' · '+tags:''))+'</div><textarea rows="3" placeholder="Qu’as-tu envie de retenir ?" id="note">'+escapeText(e.note)+'</textarea></div>'+
 '<div class="jPair">'+observation('mirrors','Heures miroirs','<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',e.mirrors?.join(' · '))+observation('numbers','Nombres récurrents','<path d="M4 8h16M4 16h16M10 3 6 21M18 3l-4 18"/>',numberText(e))+'</div>'+
 '<div class="between jFoot"><small>'+(stored?'Journal · Sur cet appareil':'Non sauvegardé')+'</small>'+btn('reset','Effacer','action','Effacer cette journée')+'</div>'+todayLink()
}
function historyList(){
 let norm=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 let days=Object.keys(entries).sort().reverse().filter(d=>{let e=entries[d];return (!filter||e.tags?.includes(filter))&&norm([d,dateName(d),e.note,numberText(e),...(e.mirrors||[]),e.mood?expressionLabel(e):'',...(e.tags||[]).map(k=>themes[k])].join(' ')).includes(norm(search))})
 return days.map(d=>{let e=entries[d];return btn('entry:'+d,(e.mood?'<span style="width:42px;flex-shrink:0">'+face(e.mood,e.shade)+'</span>':'')+'<span style="flex:1;overflow-wrap:anywhere">'+dateName(d)+' '+d.slice(0,4)+'<small>'+escapeText([e.mood?expressionLabel(e):'',e.note?.slice(0,76),(e.tags||[]).map(k=>themes[k]).join(' · '),e.mirrors?.join(' · '),numberText(e)].filter(Boolean).join(' · '))+'</small></span>'+arrow(1),'info')}).join('')||(search||filter?'<p class="center muted sep">Aucune journée trouvée.</p>':'<div class="center sep"><h2>Ton journal commence ici</h2>'+btn('tab:0','Écrire ma première note','action')+'</div>')
}
function journalOverview(){
 const today=nowDay(),start=freqPeriod===2?'':inc(today,freqPeriod===0?-6:-29)
 const data=Object.entries(entries).filter(([d,e])=>d>=start&&d<=today&&e.mood).map(([,e])=>e.mood)
 const stats=data.length?'<div class="jStats">'+levels.map(n=>'<div>'+face(n)+'<span>'+moods[n]+'</span><b>'+Math.round(100*data.filter(q=>q===n).length/data.length)+' %</b></div>').join('')+'</div>':'<p class="muted gap">Aucune humeur sur cette période.</p>'
 return seg('freqPeriod',['7 jours','30 jours','Tout'],freqPeriod)+'<div class="between"><h2>Mes humeurs</h2><small>'+(data.length?data.length+' jour'+(data.length>1?'s':''):'')+'</small></div>'+stats+frequencyPanel()
}
function journal(){
 const title=tab?'<h1>Mon journal</h1>':dateHead(dateName(day))
 const tabs='<div class="jTabs">'+['Journée','Historique','Bilan'].map((name,i)=>btn('tab:'+i,name,'','',press(i===tab))).join('')+'</div>'
 const content=tab===0?logPanel():tab===2?journalOverview():'<div class="jSearch"><input type="search" aria-label="Rechercher dans le journal" placeholder="Rechercher…" value="'+escapeText(search)+'" id="search">'+btn('jFilter',filter?themes[filter]+' ×':'Filtrer','action')+'</div><div id="results">'+historyList()+'</div>'
 return artwork()+'<section class="sheet">'+title+tabs+content+(tab?'<div class="row sep">'+btn('export','Exporter','action')+btn('import','Importer','action')+btn('eraseJournal','Tout effacer','action')+'</div>':'')+'</section>'
}
function trio(){
 return '<div class="trio" role="group" aria-label="Repères du thème natal">'+[chart.positions.Sun,chart.positions.Moon,chart.houses.ascendant].map((lon,i)=>{
 let k=Math.floor(E.mod(lon)/30),name=['Soleil','Lune','Ascendant'][i],value=sig[k],col=(dark?['#ffd575','#d6b694','#c6daff','#adcaed']:['#df9f08','#876346','#8275a8','#5085ad'])[k%4]
 return btn('trio:'+i,'<span>'+name+'</span> '+svg(glyph(20,29,zod[k],33,'currentColor')+path('M4 35H36','none',col,3),'0 0 40 39','width="39" height="38"')+'<b>'+value+'</b>','','','aria-pressed="'+(i===2?mode===1&&choice===0:mode===0&&planets[choice]===['Sun','Moon'][i])+'"')
 }).join('')+'</div>'
}
function selectionBar(title,sub){
 return '<div class="head">'+btn('move:-1',arrow(-1),'','Précédent')+'<div class="center" aria-live="polite"><h3>'+title+'</h3><small>'+sub+'</small></div>'+btn('move:1',arrow(1),'','Suivant')+'</div>'
}
function balance(){
 const names=['Feu','Terre','Air','Eau'],cols=['#f6a28d','#b1e6af','#f8df7c','#a9bfe8'],mods=['Cardinal','Fixe','Mutable']
 const art=['M24 4C27 14 39 19 37 31C36 40 30 44 23 44C15 44 10 38 11 30C12 23 17 21 18 15C22 18 22 22 23 25C28 19 26 11 24 4Z','M3 42L18 14L26 28L32 20L45 42Z','M6 18H29C39 18 38 6 30 8M6 26H38C47 26 45 40 35 37M6 34H20C27 34 27 44 20 42','M24 4C30 15 38 22 38 31C38 39 32 44 24 44C16 44 10 39 10 31C10 22 18 15 24 4Z']
 let list=planets.map((p,i)=>{let k=Math.floor(E.mod(chart.positions[p])/30);return {p,i,k,el:k%4,m:k%3}})
 let head=names.map((n,e)=>'<div class="elh" style="--c:'+cols[e]+'">'+svg(path(art[e],e===2?'none':cols[e],I,2.6),'0 0 48 48','width="40" height="40"')+'<b>'+n+'</b><small>'+Math.round(list.filter(v=>v.el===e).length*100/list.length)+' %</small></div>').join('')
 let rows=mods.map((n,m)=>{let row=list.filter(v=>v.m===m);return '<div class="modh"><b>'+n+'</b><small>'+row.length+'</small></div>'+names.map((q,e)=>'<div class="cellb" style="--c:'+cols[e]+'">'+row.filter(v=>v.el===e).map(v=>btn('astre:'+v.i,glyphs[v.i]+'\uFE0E'+rxInline(v.p),'token',titles[v.p]+(chart.retrogrades[v.p]?' rétrograde':'')+' · '+sig[v.k]+' · '+q+' · '+n)).join('')+'</div>').join('')}).join('')
 return '<h2 class="sep">Éléments et modalités</h2><div class="balance"><div></div>'+head+rows+'</div><p class="muted gap">'+list.length+' astres · Sans pondération</p>'
}
const profileLine=()=>'<div class="between natalBanner">'+landscape(1)+'<p>'+(profile?escapeText(profile.city)+' · '+dtf(profile.date)+' '+profile.date.slice(0,4)+(profile.unknown?' · heure inconnue':' · '+escapeText(profile.time)):'Thème natal · Profil d’exemple')+'</p>'+btn('profile',profile?'Modifier':'Saisir ma naissance','action')+'</div>'
function natalNoTime(){
 const [a,b]=civilDayEdges(E,profile.date,profile.timezone).map(at=>signAt(E.longitude('Moon',at)))
 const p=planets[choice%planets.length]
 let detail=p==='Moon'&&a!==b?a+' ou '+b:pos(chart.positions[p])
 return artwork()+'<section class="sheet"><h1>Mon ciel</h1>'+profileLine()+'<p class="sep">Heure inconnue. Positions calculées à midi, sans Ascendant ni maisons.</p>'+selectionBar(titles[p]+rxInline(p),detail)+balance()+'</section>'
}
function natal(){
 if(profile?.unknown)return natalNoTime()
 let fg=dark?'#FFF5E0':I,paperColor=dark?'#30243e':'#fff9ed',astr=planets[choice%10],info=chart.aspects[choice%chart.aspects.length],cs=chart.houses.cusps
 let title=mode===3?'':mode===0?titles[astr]+rxInline(astr)+' en '+signAt(chart.positions[astr]):mode===1?(choice===0?'Ascendant en '+signAt(chart.houses.ascendant):'Maison '+roman[choice%12]):titles[info.a]+rxInline(info.a)+' · '+titles[info.b]+rxInline(info.b)
 let sub=mode===3?'':mode===0?pos(chart.positions[astr])+' · Maison '+roman[E.houseOf(chart.positions[astr],cs)-1]:mode===1?pos(cs[choice%12])+(choice===0?' · Maison I':' · '+chart.houses.system):info.aspect+' · Orbe '+info.orb.toFixed(2).replace('.',',')+'°'
 return artwork()+'<section class="sheet"><div class="between"><h1>Mon ciel</h1>'+btn('full',full?'Complet':'Essentiel','action',(full?'Complet':'Essentiel')+' · Afficher les aspects secondaires',press(full))+'</div>'+profileLine()+(chart.houses.polarFallback?'<p>Latitude polaire · Maisons égales</p>':'')+trio()+
 btn('wheel','<span class="sr">Roue natale, parcourir la sélection</span>'+svg(wheel(150,150,145,fg,paperColor),'0 0 300 300'),'wheel')+seg('pane',['Positions','Équilibre','Aspects'],mode===3?1:mode===2?2:0)+
 (mode===3?balance():selectionBar(title,sub))+'</section>'
}
function popup(title,body){
 if(!dlg.open)restore=document.activeElement?.dataset.do
 dlg.innerHTML='<div class="between"><h2 id="titre">'+title+'</h2>'+btn('close',icon('<path d="M6 6l12 12M6 18 18 6"/>'),'arrow','Fermer')+'</div>'+body
 if(!dlg.open)dlg.showModal()
 else dlg.querySelector('button').focus()
}
function birthEditor(){
 editBirth({E,profile:savedProfile,popup,dialog:dlg,save(next){
  const nextChart=E.natalChart(next)
  updateState({profile:next})
  savedProfile=next
  profile={...next,city:next.place.label,unknown:!next.timeKnown}
  chart=nextChart
  choice=mode=0
  cache.clear()
  dlg.close()
  draw(false,true)
 }})
}
function settings(){
 popup('Paramètres',btn('profile',profile?'Modifier ma naissance':'Saisir ma naissance','outline')+'<h3 class="gap">Thème</h3>'+seg('paper',['Système','Clair','Sombre'],themeChoice)+'<h3 class="sep">Ambiance du ciel</h3>'+btn('scene:0','Automatique · Soleil à Paris',scene?'outline':'solid','',press(!scene))+'<div class="seg skyTimes" role="group" aria-label="Ambiance du ciel">'+times.map((q,i)=>btn('scene:'+(i+1),q,'','',press(scene===i+1))).join('')+'</div>'+(until?btn('sim','Arrêter l’aperçu','outline','','id="sim"'):btn('sim','24 h en 24 secondes','outline','','id="sim"')+btn('cycle','Cycle lunaire en 18 secondes','outline'))+'<p class="muted sep">Heure de Paris · Les autres dates sont consultées à midi. Thème tropical · Données sur cet appareil.</p>'+btn('backup','Sauvegarder mes données','outline')+btn('restore','Restaurer une sauvegarde','outline')+btn('resetAll','Effacer mes données','outline')+'<div id="engineOption"></div>')
 showEngineOption({E,dialog:dlg,seg,dates:()=>[new Date(),new Date(chart.birth)],refresh(){
  chart=E.natalChart(profile||EXAMPLE);cache.clear();draw(false,true)
 }})
}
function nuance(n){
 shadeMood=n
 if(!n)return popup('Quelle humeur ?',faces().replaceAll('mood:','family:'))
 popup(moods[n]+' · Quelle nuance ?','<div class="choices">'+shades[n].map((v,j)=>btn('shade:'+j,face(n,j)+v,'','',press(entries[day]?.mood===n&&entries[day]?.shade===j))).join('')+'</div>'+btn('shade:-1','Garder « '+moods[n]+' »','outline'))
}
function setDay(d){day=d;follow=d===nowDay()}
function save(obj){
 let e={...entries[day],...obj}
 if(!e.mood&&!e.note&&!e.tags?.length&&!e.mirrors?.length&&!e.numbers&&e.energy==null)delete entries[day]
 else entries[day]=e
 scheduleWrite()
}
function setMood(n,j=null){save({mood:n,shade:j});status(dtf(day)+' · '+expressionLabel(entries[day]))}
function move(n){if(mode===3||profile?.unknown)mode=0;choice=E.mod(choice+n,[planets.length,12,chart.aspects.length][mode])}
function skyHeight(){return Math.max($('.skybox>div').offsetHeight+25,page.clientHeight-$('.jour .art').offsetHeight-155)}
function setOpen(value){
 opened=value
 let box=$('.skybox'),art=$('.jour .art');if(!box)return
 let h=skyHeight()
 $('.jour').classList.toggle('open',value)
 $('.jour').style.setProperty('--drag',(value?h:0)+'px')
 box.setAttribute('aria-hidden',!value)
 box.inert=!value
 for(let el of [art,$('.grip')]){
 el.setAttribute('aria-expanded',value)
 el.setAttribute('aria-label',(value?'Replier':'Déployer')+' le ciel'+(el===art?'':' · '+dateName(day)))}
 if(!value)page.scrollTop=0
 $('.jour').classList.toggle('scrolled',page.scrollTop>1)
}
let room=''
const rooms=['Numérologie','Matrice du destin','Ba Zi']
function pathSteps(date){
 const sum=s=>[...String(s)].reduce((t,d)=>t+(+d||0),0),steps=[sum(date)]
 while(steps.at(-1)>9&&![11,22,33].includes(steps.at(-1)))steps.push(sum(steps.at(-1)))
 return steps
}
function seal(i,num){
 const star=(x,y,r)=>'<path transform="translate('+x+' '+y+') scale('+r+')" fill="#ffedac" stroke="#432846" stroke-width="1.3" d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10Z"/>'
 let art=''
 if(!i)art='<g class="starpath" stroke="#ffd398" fill="none"><circle cx="70" cy="70" r="55" stroke-dasharray="2 5"/><ellipse cx="70" cy="70" rx="66" ry="36" transform="rotate(-32 70 70)"/>'+star(24,40,1.3)+star(109,108,1)+star(104,24,.75)+'</g><circle cx="70" cy="70" r="39" fill="#ffbbac" stroke="#321f3d" stroke-width="2"/><circle cx="70" cy="67" r="36" fill="#ffe5ae"/><text x="70" y="85" text-anchor="middle" fill="#452644" font-family="Fraunces,Georgia,serif" font-size="46" font-weight="700">'+num+'</text>'
 if(i===1)art='<g stroke="#483258" stroke-width="2" fill="none"><circle cx="70" cy="70" r="52" fill="#c6afe8"/><path d="M70 18 122 70 70 122 18 70Z M33 33H107V107H33Z M33 33 107 107 M33 107 107 33 M70 18V122M18 70H122"/>'+Array.from({length:8},(_,j)=>'<circle transform="rotate('+45*j+' 70 70)" cx="70" cy="18" r="6" fill="'+(j%2?'#fff5dc':'#fca8ae')+'"/>').join('')+'<circle cx="70" cy="70" r="18" fill="#fff3cd"/></g>'+star(70,70,1.15)
 if(i===2)art='<circle cx="70" cy="68" r="53" fill="#ffac85"/><g stroke="#49283d" stroke-width="2" stroke-linejoin="round">'+[0,1,2,3].map((j)=>'<g transform="translate('+(19+27*j)+' '+(j===0||j===3?47:32)+')"><rect width="21" height="62" rx="9" fill="'+(j%2?'#fff0c1':'#ed827e')+'"/><path d="M0 31H21M6 17l4-6 5 6-5 6Z" fill="#ffe5ae"/><circle cx="10.5" cy="46" r="4" fill="#61405d"/></g>').join('')+'</g>'+star(22,28,.8)+star(117,36,1)
 return '<svg class="xseal '+(i===2?'bazi':'')+'" viewBox="0 0 140 140" aria-hidden="true">'+art+'</svg>'
}
let lakeId=0
function landscape(i=0){
 const variants=['0 0 360 100','86 4 244 60','0 0 300 92']
 const forestView='<path d="M0 64Q58 22 120 62T240 47T300 45V98H0Z" fill="var(--ridge)"/>'+[0,1].map(row=>'<g fill="'+(row?'#392847':'var(--forest)')+'">'+Array.from({length:34},(_,j)=>{
 const x=j*9.5,depth=(1+Math.cos(x/44))*.5
 const h=7+(row?18:32)*depth+((j*23+row*7)%17)
 return '<path transform="translate('+x+' 96) scale('+(h/40)+')" d="M-14 0L-6-14H-10L-4-25H-6Q0-45 1-39L7-25H4L11-14H7L14 0Z"/>'
 }).join('')+'</g>').join('')

 const stars=[[12,19,1],[37,13,1.3],[56,30,1],[62,9,1],[94,21,1.4],[49,75,1],[6,68,1],[87,78,1]]
 return '<svg class="horizonStars" aria-hidden="true">'+stars.map(([x,y,r],j)=>'<circle cx="'+x+'%" cy="'+y+'%" r="'+r+'" fill="#fff5c9" opacity="'+(j%2?.7:.45)+'"/>').join('')+'</svg><svg class="xhills" viewBox="'+variants[i]+'" preserveAspectRatio="none" aria-hidden="true">'+(i===2?forestView:lakeside('water'+(++lakeId)))+'</svg>'
}
function explorerTiles(){
 const num=pathSteps(profile?.date||EXAMPLE.date).at(-1)
 const sub=[profile?'Mon chemin de vie':'Chemin de vie · Exemple','Aperçu','Quatre piliers · Aperçu']
 return '<h1>Explorer</h1><div class="xgrid">'+rooms.map((r,i)=>btn('room:'+(i+1),landscape(i)+'<span class="xcopy"><strong>'+r+'</strong><small>'+sub[i]+'</small>'+(i?'':'<em>Découvrir '+arrow(1)+'</em>')+'</span>'+seal(i,num),'xtile',r+' · '+sub[i]+(i?'':' · '+num))).join('')+'</div>'
}
function explorer(){
 let body=''
 if(!room)body=explorerTiles()
 else {
 let i=Number(room)-1
 body=btn('room','‹　Explorer','action')+'<h1>'+rooms[i]+'</h1><div class="xdetail">'
 if(i===0){
 let date=profile?.date||EXAMPLE.date,steps=pathSteps(date)
 body+='<small>Chemin de vie · '+(profile?'Mon profil':'Exemple')+'</small><div class="portraitSeal">'+landscape(0)+seal(0,steps.at(-1))+'</div><p>'+date.split('-').reverse().join('/')+' → '+steps.join(' → ')+'</p><p>Somme des chiffres de la date, réduite en conservant 11, 22 et 33.</p>'+btn('profile','Modifier mon profil','xcta')
  }else body+='<div class="portraitSeal">'+landscape(i)+seal(i)+'</div><h2>Aperçu</h2><p>'+(i===1?'Une figure interactive construite à partir de ta date de naissance.':'Quatre piliers pour explorer l’année, le mois, le jour et l’heure de naissance.')+'</p><small>Module à venir</small>'
 body+='</div>'
 }
 return artwork()+'<section class="sheet">'+body+'</section>'
}
function draw(slide=false,keep=false){

 let focus=document.activeElement?.dataset.do,offset=page.scrollTop
 let ix=views.indexOf(view)
 sky()
 if(!nav.childElementCount){
  const compass='<circle cx="12" cy="12" r="9.5"/><path d="M17 7l-3 7-7 3 3-7Z M10 10l4 4M12 1v2m0 18v2M1 12h2m18 0h2"/>'
  const book='<path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 8l4 .7M15 8.7l4-.7"/>'
  const wheel='<g stroke-width="1.55"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6.6"/>'+Array.from({length:12},(_,i)=>'<path d="M12 2v3.4" transform="rotate('+i*30+' 12 12)"/>').join('')+'<path d="M8 16.8 11 6l6.5 9Z"/></g>'
  const shapes=[wheel,originalIcons[1][1],originalIcons[0][1],book,compass]
  nav.innerHTML='<i class="selection" aria-hidden="true"></i>'+labels.map((v,i)=>btn('go:'+views[i],'<span>'+icon(shapes[i])+'</span>'+v,'',v)).join('')
 }
 const marker=nav.firstElementChild
 if(marker.dataset.pos!==String(ix)){
  const moved=marker.dataset.pos!=null
  marker.dataset.pos=ix
  marker.style.transform='translateX('+ix*100+'%)'
  if(moved&&!reduce.matches&&marker.animate){
   marker.getAnimations().filter(a=>a.animationName==='stretch'||a.id==='stretch').forEach(a=>a.cancel())
   marker.animate([{scale:'1 1'},{scale:'1.14 .94',offset:.38},{scale:'.96 1.03',offset:.78},{scale:'1 1'}],{id:'stretch',duration:340,easing:'ease-out'})
  }
  nav.querySelectorAll('button').forEach((el,i)=>i===ix?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current'))
 }
 let oldArt=view==='cal'&&$('.cal .art')
 page.innerHTML='<article class="'+view+'">'+({jour:homeBody,cal:calendar,explore:explorer,journal,theme:natal})[view]()+'</article>'
 if(oldArt)$('.cal .art').replaceWith(oldArt)
 if(view==='cal')fitCalendarTabs()
 paintSky($('.art'),skyState)
 if(view==='jour')setOpen(opened)
 if(slide&&!reduce.matches)$('article').animate([{opacity:.55,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0px)'}],{duration:210})
 if(focus&&!dlg.open)document.querySelector('[data-do="'+focus+'"]')?.focus({preventScroll:true})
 page.scrollTop=keep?offset:0
}


let drag=null,hold=null,swallow=0
dlg.addEventListener('input',event=>{if(event.target.closest('.freeEntry'))event.target.setCustomValidity('')})
dlg.addEventListener('submit',event=>{
 const form=event.target
 if(!form.matches('.freeEntry'))return
 event.preventDefault()
 const input=form.querySelector('input'),kind=form.dataset.kind
 const error=recordObservation(kind,input.value.trim())
 if(error){input.setCustomValidity(error);input.reportValidity();return}
 persist();draw(false,true);dlg.close()
})
gear.onclick=settings;gear.onfocus=()=>page.scrollTop=0
dlg.onclose=()=>{if(restore)document.querySelector('[data-do="'+restore+'"]')?.focus({preventScroll:true});else gear.focus({preventScroll:true})}
document.addEventListener('click',e=>{
 let button=e.target.closest('button[data-do]')
 if(!button)return
 if(e.detail&&performance.now()<swallow&&button.closest('main')){e.preventDefault();return}
 let [act,v]=button.dataset.do.split(':'),n=Number(v),keep=true,slide=false
 switch(act){
 case 'backup':if(canSave)exportJournal(true);else status('Stockage indisponible');return
 case 'restore':importJournal(true);return
 case 'resetAll':
  if(confirm('Supprimer définitivement le profil, les journaux et les réglages de cet appareil ?')){
   clearTimeout(pendingWrite);pendingWrite=null
   try{clearAll()}catch{status('Suppression impossible');return}
   forgetEngine()
   settled().then(()=>location.reload(),()=>{})
  }
  return
 case 'room':room=v||'';keep=false;slide=true;break
 case 'numCycle':
 dlg.querySelectorAll('.cycles button').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===n)))
 dlg.querySelector('#numberView').innerHTML=numberView(n);return
 case 'dailyNum':showNumbers();return
 case 'dailyBirth':birthEditor();return

 case 'go':room='';if(v===view&&v==='jour')setDay(nowDay());view=v;tab=0;opened=false;keep=false;slide=true;break
 case 'sky':setOpen(!opened);return
 case 'today':setDay(nowDay());break
 case 'date':setDay(inc(day,n));break
 case 'day':setDay(v);break
 case 'month':{let d=dateOf(day),j=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);setDay(inc(d.toISOString().slice(0,10),Math.min(j,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate())-1));break}
 case 'lunar':lunar=!!n;break
 case 'mood':setMood(n);break
 case 'family':nuance(n);return
 case 'nuance':nuance(entries[day]?.mood);return
 case 'shade':setMood(shadeMood,n<0?null:n);dlg.close();break
 case 'jTags':themePicker(false);return
 case 'jFilter':if(filter){filter='';break}themePicker(true);return
 case 'tag':{let tags=new Set(entries[day]?.tags||[]);if(tags.has(v))tags.delete(v);else tags.add(v);save({tags:[...tags]});button.setAttribute('aria-pressed',tags.has(v));break}
 case 'freqPeriod':freqPeriod=n;break
 case 'numbers':case 'mirrors':observationPicker(act);return
 case 'removeHour':
  save({mirrors:entries[day].mirrors.filter((_,i)=>i!==n)})
  button.closest('.countLine').remove()
  dlg.querySelector('input').focus()
  persist();break
 case 'subtractNumber':case 'addNumber':{
  if(!validNumber(v))return
  const count=changeNumber(v,act==='addNumber'?1:-1)
  const row=button.closest('.countLine')
  if(count)row.querySelector('output').textContent=count
  else{row.remove();dlg.querySelector('input').focus()}
  persist();break
 }
 case 'energy':save({energy:entries[day]?.energy===n?null:n});break
 case 'reset':popup('Effacer cette journée ?',btn('yes','Effacer le '+dtf(day),'outline')+btn('close','Annuler','solid'));return
 case 'yes':delete entries[day];persist();dlg.close();break
 case 'tab':tab=n;keep=false;break
 case 'filter':dlg.close();filter=filter===v?'':v;break
 case 'entry':tab=0;setDay(v);keep=false;break
 case 'full':full=!full;break
 case 'trio':mode=n===2?1:0;choice=n===2?0:planets.indexOf(n===0?'Sun':'Moon');break
 case 'mode':mode=n;choice=0;break
  case 'row':choice=n;break
  case 'astre':mode=0;choice=n;break
  case 'pane':mode=[0,3,2][n];choice=0;break
  case 'ciel':astroPanel(n);return
  case 'profile':birthEditor();return
  case 'eraseJournal':
   if(confirm('Effacer le journal, ses archives et ses brouillons de cet appareil ?')){
     try{clearJournal();entries={};canSave=stored=true;draw()}catch{status('Suppression impossible')}
   }
   return
  case 'export':exportJournal();return
  case 'import':importJournal();return
 case 'move':move(n);break
 case 'wheel':{
 if(!e.detail){move(1);break}
 let rect=button.querySelector('svg').getBoundingClientRect(),x=(e.clientX-rect.left)*300/rect.width-150,y=(e.clientY-rect.top)*300/rect.height-150
 let a=E.mod(Math.atan2(y,-x)*180/Math.PI+chart.houses.ascendant),r=Math.hypot(x,y)
 if(r<=63){mode=2;move(1)}
 else if(r<=85){mode=1;choice=E.houseOf(a,chart.houses.cusps)-1}
 else {mode=0;let lab=E.layoutPlanetLabels(chart.positions,16),ds=planets.map(k=>E.angularDistance(a,lab[k].labelLongitude));choice=ds.indexOf(Math.min(...ds))}break}
 case 'paper':try{updateState({appearance:['system','light','dark'][n]})}catch{status('Préférence non enregistrée')}themeChoice=n;paper();settings();dlg.querySelector('[data-do="paper:'+n+'"]').focus();break
 case 'scene':scene=n;until=0;sky();settings();dlg.querySelector('[data-do="scene:'+n+'"]').focus();return
 case 'sim':case 'cycle':
 if(until){until=0;scene=priorScene}
 else {priorScene=scene;demoMoon=act==='cycle';until=performance.now()+(demoMoon?18000:24000)}
 dlg.close();sky();page.scrollTop=0;return
 case 'close':dlg.close();return
 default:return
 }
 draw(slide,keep)
})
page.addEventListener('input',e=>{if(e.target.id==='note')save({note:e.target.value});if(e.target.id==='search'){search=e.target.value;$('#results').innerHTML=historyList()}})
page.addEventListener('contextmenu',e=>{if(e.target.closest('.faces'))e.preventDefault()})
page.addEventListener('pointerdown',e=>{
 if(e.button||!e.isPrimary||dlg.open)return
 swallow=0
 let q=e.target.closest('[data-do^="mood:"]')
 let x=e.clientX,y=e.clientY
 if(q)hold={x,y,id:setTimeout(()=>{hold=null;drag=null;swallow=performance.now()+440;nuance(+q.dataset.do.split(':')[1])},480)}
 if(view!=='jour'||!e.target.closest('.jour'))return
 const grip=!!e.target.closest('.grip,.art')
 drag={x,y,time:performance.now(),id:e.pointerId,h:skyHeight(),top:$('.skybox').offsetHeight,axis:null,grip,scroll:page.scrollTop}
})
function unhold(){if(hold)clearTimeout(hold.id);hold=null}
function swipeAxis(dx,dy){
 if(Math.max(Math.abs(dx),Math.abs(dy))<10)return null
 if(Math.abs(dx)>Math.abs(dy)*1.15)return 'x'
 if(Math.abs(dy)>Math.abs(dx)*1.15)return 'y'
 return null
}
page.addEventListener('pointermove',e=>{
 if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)unhold()
 if(!drag||drag.id!==e.pointerId)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!drag.axis){
  const axis=swipeAxis(dx,dy)
  if(!axis)return
  if(axis==='y'&&!drag.grip&&!opened&&(drag.scroll>1||dy<0)){
   drag.axis='scroll'
  }else{
   drag.axis=axis
   page.setPointerCapture?.(e.pointerId)
  }
 }
 if(drag.axis==='scroll'){
  if(e.pointerType==='mouse'||!CSS.supports('touch-action','pan-down pinch-zoom'))page.scrollTop=drag.scroll-dy
  return
 }
 if(drag.axis==='y'&&!reduce.matches){
  const panel=$('.jour')
  panel.classList.add('dragging')
  panel.style.setProperty('--drag',Math.max(0,Math.min(drag.h,drag.top+dy))+'px')
 }
})
function finish(e){
 unhold();if(!drag||drag.id!==e.pointerId)return
 const {x,y,time,h,scroll,grip,axis:locked}=drag
 const dy=e.clientY-y,dx=e.clientX-x,axis=drag.axis||swipeAxis(dx,dy)
 drag=null
 if(!axis||view!=='jour')return
 swallow=performance.now()+260
 $('.jour')?.classList.remove('dragging')
 if(axis==='scroll'||(!locked&&axis==='y'&&!grip&&!opened&&(scroll>1||dy<0)))return
 if(e.type==='pointercancel'||e.type==='lostpointercapture'){
  if(axis==='y')setOpen(opened)
  return
 }
 if(axis==='x'&&Math.abs(dx)>40){setDay(inc(day,dx<0?1:-1));draw(false,true)}
 else if(axis==='y'){
  const speed=Math.abs(dy)/Math.max(1,performance.now()-time)
  const commit=Math.abs(dy)>=Math.min(72,Math.max(48,h*.14))||(Math.abs(dy)>=26&&speed>.4)
  setOpen(commit?dy>0:opened)
 }
}
page.addEventListener('pointerup',finish);page.addEventListener('pointercancel',finish)
page.addEventListener('lostpointercapture',e=>{if(e.target===page)finish(e)})
document.addEventListener('keydown',e=>{
 if(dlg.open||/INPUT|TEXTAREA/.test(e.target.tagName)||view!=='jour')return
 if(['ArrowRight','ArrowLeft'].includes(e.key)){setDay(inc(day,e.key==='ArrowRight'?1:-1));draw(false,true)}
 else if(['ArrowUp','ArrowDown','Escape'].includes(e.key)){e.preventDefault();setOpen(e.key==='ArrowDown')}
})
sys.addEventListener('change',()=>{paper();if((view==='theme'||view==='cal'))draw(false,true)})
function update(){

 sky();if(view==='cal'&&!dlg.open&&day===nowDay()){let stamp=signAt(E.longitude(lunar?'Moon':'Sun',when()));if(!$('.dateTitle').textContent.endsWith(' en '+stamp))draw(false,true)}
 if(follow&&day!==nowDay()&&!drag&&!hold&&!dlg.open&&document.activeElement?.id!=='note'){setDay(nowDay());draw(false,true)}
 if(view==='jour'&&follow&&!drag&&!hold&&!dlg.open){
 let el=document.createElement('div');el.innerHTML=homeBody()
 for(let q of ['.legend','.evCount','.skygrid','.arc','.jourTitle','.phase','.events'])if(el.querySelector(q)&&$(q))$(q).replaceWith(el.querySelector(q))
 }
}

let stored=false
function cleanEntries(o){
 let out={}
 for(let [d,e] of Object.entries(o||{})){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!e||typeof e!=='object')continue
  let c={}
  if(levels.includes(e.mood)){c.mood=e.mood;if(Number.isInteger(e.shade)&&shades[e.mood][e.shade]!==undefined)c.shade=e.shade}
  if(typeof e.note==='string')c.note=e.note
  if(e.numbers&&typeof e.numbers==='object'&&!Array.isArray(e.numbers)){
   const valid=numberKeys(e).filter(k=>Number.isSafeInteger(e.numbers[k])&&e.numbers[k]>0)
   if(valid.length)c.numbers=Object.fromEntries(valid.map(k=>[k,e.numbers[k]]))
  }
  if(Array.isArray(e.mirrors)){
   const hours=[...new Set(e.mirrors.map(normalizeHour).filter(Boolean))].sort()
   if(hours.length)c.mirrors=hours
  }
  if(Array.isArray(e.tags))c.tags=e.tags.filter(t=>Object.hasOwn(themes,t))
  if([0,1,2].includes(e.energy))c.energy=e.energy
  if(Object.keys(c).length)out[d]=c
 }
 return out
}
let canSave=true, pendingWrite
function scheduleWrite(){
 clearTimeout(pendingWrite)
 pendingWrite=setTimeout(persist,350)
}
function persist(){
 clearTimeout(pendingWrite)
 pendingWrite=null
 if(!canSave)return
 try{
  updateState({journal:entries,journalVersion:2})
  stored=true
 }catch{stored=false;status('Journal non sauvegardé')}}
try{entries=loadJournal(cleanEntries);stored=true}catch{canSave=false;status('Journal indisponible. Données originales conservées.')}
window.addEventListener('pagehide',()=>{if(pendingWrite)persist()})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&pendingWrite)persist()
})
function exportJournal(all=false){
 const data=all?{...readState(),format:'astra-public-v1',journal:entries,journalVersion:2}:entries
 const name=all?'astra.json':'astra-journal.json',text=JSON.stringify(data)
 if(!saveFile(name,text))popup('Sauvegarde impossible','<p class="gap">Mets à jour « Android System WebView » dans le Play Store, puis recommence.</p>')
}
function importJournal(all=false){
 let f=document.createElement('input');f.type='file';f.accept='.json,application/json'
 f.onchange=async()=>{try{const raw=JSON.parse(await f.files[0].text())
 if(all){
  if(raw.format!=='astra-public-v1'||!raw.journal||typeof raw.journal!=='object'||Array.isArray(raw.journal))throw Error()
  if(raw.profile){E.validateProfile(raw.profile);E.natalChart(raw.profile)}
  if(!confirm('Remplacer toutes les données locales par cette sauvegarde ?'))return
  const journal=mergeJournal(raw,{},cleanEntries)
  replaceState({...raw,journal,journalVersion:2,journalArchive:raw.journalArchive||raw.journal})
  clearTimeout(pendingWrite);pendingWrite=null
  settled().then(()=>location.reload(),()=>{});return
 }
 let data=raw.format==='astra-public-v1'?mergeJournal(raw,{},cleanEntries):cleanEntries(raw);if(!Object.keys(data).length)throw 0;if(Object.keys(data).some(d=>entries[d])&&!confirm('Remplacer les journées déjà présentes dans le journal ?'))return;Object.assign(entries,data);persist();draw(false,true);popup('Import terminé','<p class="gap">'+Object.keys(data).length+' journée(s) importée(s).</p>')}catch{popup('Import impossible','<p class="gap">Ce fichier ne contient pas de journal lisible.</p>')}}
 f.click()
}
function makePaper(){
 const grain=document.createElement('canvas'),rand=brushSeed(12)
 grain.width=grain.height=192
 const c=grain.getContext('2d'),im=c.createImageData(192,192)
 for(let i=0;i<im.data.length;i+=4){im.data[i]=im.data[i+1]=im.data[i+2]=rand()*255;im.data[i+3]=255}
 c.putImageData(im,0,0);app.style.setProperty('--grain','url('+grain.toDataURL()+')')
}
makePaper();paper();view="jour";opened=false;draw();setInterval(update,30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update();else clearTimeout(frameTimer)})
page.addEventListener('scroll',()=>{gear.style.transform='translateY('+(-Math.min(page.scrollTop,100))+'px)';if(view==='jour')$('.jour')?.classList.toggle('scrolled',page.scrollTop>1)});window.addEventListener('resize',()=>{;if(view==='cal')fitCalendarTabs();else if(opened&&view==='jour')setOpen(true)})


window.ASTRA_HANDLE_BACK=()=>{
 if(pendingWrite)persist()
 if(hasPendingWrites())return true
 if(dlg.open)dlg.close()
 else if(room){room='';draw()}
 else if(view!=='jour'){view='jour';draw()}
 else return false
 return true
}
}

// The vault answers asynchronously; localStorage does not. The shell starts only once one of them owns the state.
let vaultOpen=false
async function startFromVault(E){
 // A second call only follows a failed test engine: the vault stays open.
 if(!vaultOpen)try{
  if(!window.ASTRA_NATIVE_STORAGE)throw Error('Native storage unavailable')
  if(window.ASTRA_STORAGE_READY!==true)await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Native storage unavailable')),15000)
   window.addEventListener('astra-storage-ready',()=>{clearTimeout(timer);resolve()},{once:true})
  })
  await openVault(showStorageFailure)
  vaultOpen=true
 }catch(error){
  console.warn(error.message)
  if(error.code==='migration-pending')showMigrationPending()
  else showStorageFailure()
  return
 }
 start(E)
}
window.startAstra=E=>usesVault()?startFromVault(E):start(E)
