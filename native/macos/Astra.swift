import SwiftUI
import Foundation

@main
enum Launcher {
    @MainActor static func main() {
        if CommandLine.arguments.contains("--check-engine") {
            let v = astra_sky_v1(1712599200000)
            precondition(v.status == 0 && v.aspect == 0 && v.orb == 20)
            precondition(abs(v.sun - 19.38616923) < 0.00001 && v.moon < v.sun)
            precondition(astra_sky_v1(Int64.max).status != 0)
            print("Swift → astra-core OK")
            return
        }
        AstraApp.main()
    }
}

struct AstraApp: App {
    var body: some Scene {
        WindowGroup("ASTRA") {
            Today().environment(\.locale, Locale(identifier: "fr_FR"))
        }.defaultSize(width: 470, height: 675)
    }
}

extension Color {
    init(hex: Int) {
        self.init(red: Double(hex >> 16) / 255, green: Double((hex >> 8) & 255) / 255,
                  blue: Double(hex & 255) / 255)
    }
}

let ink = Color(hex: 0x32213a)
let cream = Color(hex: 0xfffaf0)

struct Landscape: View {
    let light: Int
    let phase: Double

    var body: some View {
        Canvas { ctx, size in
            let w = size.width, h = size.height
            let top = [0xac9dce, 0x8bcdea, 0x856294, 0x211c42][light]
            let base = [0xffceac, 0xffefcb, 0xffb193, 0x756195][light]
            let background = Path(CGRect(origin: .zero, size: size))
            ctx.fill(background, with: .linearGradient(Gradient(colors: [Color(hex: top), Color(hex: base)]),
                startPoint: .zero, endPoint: CGPoint(x: 0, y: h)))
            let x = w * [0.26, 0.5, 0.74, 0.5][light]
            let y = h * [0.47, 0.38, 0.47, 0.4][light]
            let r: CGFloat = 38
            let disc = Path(ellipseIn: CGRect(x: x-r, y: y-r, width: 2*r, height: 2*r))
            if light == 3 {
                for j in 0..<38 {
                    let a = w * CGFloat((j * 47) % 103) / 103
                    let b = h * CGFloat((j * j + 11) % 71) / 110
                    ctx.fill(Path(ellipseIn: CGRect(x: a, y: b, width: 2, height: 2)), with: .color(cream))
                }
                ctx.fill(disc, with: .color(ink))
                var limb = Path()
                let k = CGFloat(cos(phase * .pi / 180))
                let side: CGFloat = phase <= 180 ? 1 : -1
                limb.move(to: CGPoint(x:x, y:y-r))
                for j in 0...180 {
                    let t = CGFloat(j) * .pi / 180
                    limb.addLine(to: CGPoint(x:x + side*r*sin(t), y:y-r*cos(t)))
                }
                for j in (0...180).reversed() {
                    let t = CGFloat(j) * .pi / 180
                    limb.addLine(to: CGPoint(x:x + side*k*r*sin(t), y:y-r*cos(t)))
                }
                limb.closeSubpath()
                ctx.fill(limb, with: .color(cream))
                ctx.stroke(disc, with: .color(cream), lineWidth: 1)
            } else {
                for j in 0..<16 {
                    let t = CGFloat(j) * .pi / 8
                    var ray = Path()
                    func point(_ angle: CGFloat, _ length: CGFloat) -> CGPoint {
                        CGPoint(x:x+cos(angle)*length, y:y+sin(angle)*length)
                    }
                    ray.move(to: point(t-0.16, r-1))
                    ray.addLine(to: point(t, j.isMultiple(of:2) ? 58 : 49))
                    ray.addLine(to: point(t+0.16, r-1))
                    ctx.fill(ray, with: .color(Color(hex: 0xffca79)))
                    ctx.stroke(ray, with: .color(ink), lineWidth: 1.4)
                }
                ctx.fill(disc, with: .color(Color(hex: 0xffe59b)))
                ctx.stroke(disc, with: .color(ink), lineWidth: 1.6)
                let gaze = CGFloat(1-light)*7
                for d in [-1,1] {
                    let eye = x+gaze+CGFloat(d)*14
                    ctx.fill(Path(ellipseIn: CGRect(x:eye-2,y:y-6,width:4,height:7)),with:.color(ink))
                    ctx.fill(Path(ellipseIn: CGRect(x:eye-5,y:y+4,width:10,height:7)),with:.color(Color(hex:0xfca188)))
                }
                var smile = Path()
                smile.move(to: CGPoint(x:x+gaze-6,y:y+7))
                smile.addQuadCurve(to: CGPoint(x:x+gaze+6,y:y+7),control: CGPoint(x:x+gaze,y:y+14))
                ctx.stroke(smile,with:.color(ink),lineWidth:2)
            }
            for i in 0..<4 {
                var ridge = Path()
                ridge.move(to: CGPoint(x:0,y:h))
                for j in 0...100 {
                    let u = CGFloat(j)/100
                    let valley = 0.78 - abs(u-0.5)*0.36 + CGFloat(i)*0.064
                    let wave = sin(17*u+CGFloat(i)*2)*0.042 + cos(39*u)*0.014
                    ridge.addLine(to: CGPoint(x:w*u,y:h*(valley+wave)))
                }
                ridge.addLine(to: CGPoint(x:w,y:h))
                ridge.closeSubpath()
                ctx.fill(ridge,with:.color(ink.opacity(0.21+Double(i)*0.15)))
            }
        }.frame(height: 190).accessibilityHidden(true)
    }
}

struct Today: View {
    @State private var date = Date()
    @State private var live = true
    @State private var scene = 0
    private let names = ["Bélier","Taureau","Gémeaux","Cancer","Lion","Vierge",
                         "Balance","Scorpion","Sagittaire","Capricorne","Verseau","Poissons"]
    private let phases = ["Nouvelle lune","Premier croissant","Premier quartier","Gibbeuse croissante",
                          "Pleine lune","Gibbeuse décroissante","Dernier quartier","Dernier croissant"]
    private let aspects: [Int32:String] = [0:"Conjonction",60:"Sextile",90:"Carré",120:"Trigone",180:"Opposition"]
    private let bounds = Date(timeIntervalSince1970: -2208988800)...Date(timeIntervalSince1970: 4133980799)

    private func position(_ label: String, _ symbol: String, _ angle: Double) -> some View {
        let arc = Int((angle * 60).rounded(.down)) % 21600
        return HStack {
            Image(systemName: symbol).frame(width: 28)
            Text(label).fontWeight(.bold)
            Spacer()
            Text(names[arc/1800])
            Text(String(format: "%02d° %02d′", (arc/60)%30, arc%60)).monospacedDigit()
        }.font(.system(size: 16, design: .rounded)).padding(.vertical, 6)
    }

    private func step(_ days: Int) {
        guard let next = Calendar.current.date(byAdding: .day, value: days, to: date),
              bounds.contains(next) else { return }
        date = next
        live = false
    }

    private var controls: some View {
        VStack {
            HStack {
                Button(action: {step(-1)}) {Image(systemName:"chevron.left")}.accessibilityLabel("Jour précédent")
                DatePicker("Date et heure", selection: Binding(get:{ date },set:{ date = $0; live = false }),
                           in: bounds, displayedComponents: [.date,.hourAndMinute]).labelsHidden()
                Button(action: {step(1)}) {Image(systemName:"chevron.right")}.accessibilityLabel("Jour suivant")
            }
            HStack {
                Text(TimeZone.current.identifier).font(.caption)
                Spacer()
                Button(live ? "En direct" : "Maintenant") { date = Date(); live = true }.disabled(live)
            }
            Picker("Ambiance", selection: $scene) {
                Text("Auto").tag(0)
                Text("Aube").tag(1)
                Text("Midi").tag(2)
                Text("Soir").tag(3)
                Text("Nuit").tag(4)
            }.pickerStyle(.segmented).labelsHidden()
        }.padding(.horizontal, 22)
    }

    @ViewBuilder private func sky(_ value: AstraSky) -> some View {
        let hour = Calendar.current.component(.hour, from: date)
        let auto = hour < 6 || hour >= 21 ? 3 : (hour < 9 ? 0 : (hour < 17 ? 1 : 2))
        let light = scene == 0 ? auto : scene-1
        let phase = phases[Int((value.phase + 22.5)/45) % 8]
        VStack(spacing: 0) {
            Landscape(light: light, phase: value.phase)
            VStack(spacing: 10) {
                Text(live ? "Le ciel maintenant" : "Le ciel à cette heure").font(.system(size: 26,weight:.bold,design:.serif))
                Text(phase).bold().padding(.horizontal, 14).padding(.vertical, 6)
                    .background(Color(hex:0xffe2d7),in:Capsule())
                position("Soleil","sun.max",value.sun)
                Divider()
                position("Lune","moon",value.moon)
                Divider()
                if let aspect = aspects[value.aspect] {
                    Text(aspect + String(format:" · orbe %.2f°", Double(value.orb)/100))
                } else {
                    Text(String(format:"Écart zodiacal · %.2f°",value.separation))
                }
            }.padding(20).foregroundColor(ink).background(cream).clipShape(RoundedRectangle(cornerRadius:20))
             .overlay(RoundedRectangle(cornerRadius:20).stroke(ink,lineWidth:1.6)).padding(14)
        }.background(Color(hex:0x493650))
    }

    var body: some View {
        let result = astra_sky_v1(Int64(date.timeIntervalSince1970 * 1000))
        ScrollView {
            VStack(spacing: 16) {
                if result.status == 0 { sky(result) }
                else { Text("Calcul indisponible à cette date.").padding() }
                controls
                Text("Aperçu natif · Calculs tropicaux expérimentaux\nDécor indicatif selon l’heure locale")
                    .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.padding(.bottom,18)
        }.frame(minWidth:380,idealWidth:470,maxWidth:650,minHeight:520)
         .task {
             while !Task.isCancelled {
                 do { try await Task.sleep(nanoseconds: 30_000_000_000) } catch { return }
                 if live { date = Date() }
             }
         }
    }
}
