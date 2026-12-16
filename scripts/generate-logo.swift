#!/usr/bin/env swift
import Foundation
import AppKit
import CoreGraphics
import ImageIO

let root = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : FileManager.default.currentDirectoryPath)
let assetsDir = root.appendingPathComponent("assets")
let gifsDir = assetsDir.appendingPathComponent("gifs")

func loadGifFrame(_ filename: String, fraction: Double) -> CGImage {
    let url = gifsDir.appendingPathComponent(filename)
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil) else {
        fatalError("Cannot open GIF: \(url.path)")
    }
    let count = CGImageSourceGetCount(src)
    let idx = min(count - 1, max(0, Int(Double(count - 1) * fraction)))
    guard let cg = CGImageSourceCreateImageAtIndex(src, idx, nil) else {
        fatalError("Cannot decode frame \(idx) of \(filename)")
    }
    return cg
}

func savePNG(_ cg: CGImage, to url: URL) {
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else {
        fatalError("Failed to create PNG destination for \(url.path)")
    }
    CGImageDestinationAddImage(dest, cg, nil)
    guard CGImageDestinationFinalize(dest) else {
        fatalError("Failed to finalize PNG for \(url.path)")
    }
}

func makeSquirclePath(in rect: CGRect, radius: CGFloat) -> CGPath {
    // Apple HIG continuous rounded rect approximation using NSBezierPath
    let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
    return path.cgPath
}

func renderAppLogo(size: Int, sprite: CGImage) -> CGImage {
    let s = CGFloat(size)
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        fatalError("Failed to create CGContext")
    }
    ctx.interpolationQuality = .high
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)

    // macOS HIG icon grid: 824x824 icon tile centered inside 1024x1024 with subtle drop shadow
    let inset = s * (100.0 / 1024.0)
    let tileRect = CGRect(x: inset, y: inset, width: s - inset * 2, height: s - inset * 2)
    let cornerRadius = tileRect.width * 0.225
    let tilePath = makeSquirclePath(in: tileRect, radius: cornerRadius)

    // 1. Soft macOS drop shadow under tile
    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -s * 0.018),
        blur: s * 0.036,
        color: CGColor(red: 0.05, green: 0.01, blue: 0.10, alpha: 0.45)
    )
    ctx.addPath(tilePath)
    ctx.setFillColor(CGColor(red: 0.11, green: 0.05, blue: 0.18, alpha: 1.0))
    ctx.fillPath()
    ctx.restoreGState()

    // 2. Clipped icon tile interior
    ctx.saveGState()
    ctx.addPath(tilePath)
    ctx.clip()

    // Deep Pandemonium velvet plum-indigo vertical base gradient
    let bgColors = [
        CGColor(red: 0.22, green: 0.09, blue: 0.30, alpha: 1.0), // top rich plum
        CGColor(red: 0.12, green: 0.05, blue: 0.20, alpha: 1.0), // mid twilight
        CGColor(red: 0.07, green: 0.03, blue: 0.12, alpha: 1.0)  // bottom velvet dark
    ] as CFArray
    let bgLocations: [CGFloat] = [0.0, 0.55, 1.0]
    if let grad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: bgLocations) {
        ctx.drawLinearGradient(
            grad,
            start: CGPoint(x: tileRect.midX, y: tileRect.maxY),
            end: CGPoint(x: tileRect.midX, y: tileRect.minY),
            options: []
        )
    }

    // Warm rose-pink neon bar halo behind Fan Xun'er
    let glowColors = [
        CGColor(red: 1.00, green: 0.42, blue: 0.70, alpha: 0.50),
        CGColor(red: 0.78, green: 0.30, blue: 0.88, alpha: 0.22),
        CGColor(red: 0.55, green: 0.20, blue: 0.75, alpha: 0.0)
    ] as CFArray
    let glowLocs: [CGFloat] = [0.0, 0.48, 1.0]
    if let glow = CGGradient(colorsSpace: colorSpace, colors: glowColors, locations: glowLocs) {
        let glowCenter = CGPoint(x: tileRect.midX, y: tileRect.minY + tileRect.height * 0.56)
        ctx.drawRadialGradient(
            glow,
            startCenter: glowCenter,
            startRadius: 0,
            endCenter: glowCenter,
            endRadius: tileRect.width * 0.58,
            options: []
        )
    }

    // Subtle soft sparkle ring / moonlit bar aura
    ctx.saveGState()
    let ringCenter = CGPoint(x: tileRect.midX, y: tileRect.minY + tileRect.height * 0.54)
    let ringRadius = tileRect.width * 0.385
    ctx.setStrokeColor(CGColor(red: 1.0, green: 0.68, blue: 0.85, alpha: 0.22))
    ctx.setLineWidth(s * 0.005)
    ctx.addArc(center: ringCenter, radius: ringRadius, startAngle: 0, endAngle: .pi * 2, clockwise: false)
    ctx.strokePath()
    ctx.restoreGState()

    // 3. Draw Fan Xun'er (fan_03 frame 5: signature heterochromia + horns + pink shot glass!)
    // Balanced bust-up framing so horns, ears & pink shot glass breathe cleanly inside the squircle
    let drawW = tileRect.width * 0.99
    let aspect = CGFloat(sprite.height) / CGFloat(sprite.width)
    let drawH = drawW * aspect
    let drawX = tileRect.midX - drawW * 0.51
    let drawY = tileRect.minY - tileRect.height * 0.085

    // Subtle dark drop shadow behind character for depth
    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -s * 0.010),
        blur: s * 0.024,
        color: CGColor(red: 0.03, green: 0.0, blue: 0.07, alpha: 0.60)
    )
    ctx.draw(sprite, in: CGRect(x: drawX, y: drawY, width: drawW, height: drawH))
    ctx.restoreGState()

    // Top subtle glass sheen
    let sheenColors = [
        CGColor(red: 1.0, green: 0.92, blue: 0.98, alpha: 0.16),
        CGColor(red: 1.0, green: 0.92, blue: 0.98, alpha: 0.0)
    ] as CFArray
    if let sheen = CGGradient(colorsSpace: colorSpace, colors: sheenColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            sheen,
            start: CGPoint(x: tileRect.midX, y: tileRect.maxY),
            end: CGPoint(x: tileRect.midX, y: tileRect.maxY - tileRect.height * 0.32),
            options: []
        )
    }

    // Crisp inner rim highlight
    ctx.addPath(makeSquirclePath(in: tileRect.insetBy(dx: s * 0.004, dy: s * 0.004), radius: cornerRadius - s * 0.004))
    ctx.setStrokeColor(CGColor(red: 1.0, green: 0.72, blue: 0.88, alpha: 0.32))
    ctx.setLineWidth(s * 0.008)
    ctx.strokePath()

    ctx.restoreGState()
    return ctx.makeImage()!
}

func renderMenubarAvatar(size: Int, sprite: CGImage) -> CGImage {
    let s = CGFloat(size)
    let colorSpace = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: nil,
        width: size,
        height: size,
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    ) else {
        fatalError("Failed to create menubar CGContext")
    }
    ctx.interpolationQuality = .high
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)

    let pad = s * 0.05
    let circleRect = CGRect(x: pad, y: pad, width: s - pad * 2, height: s - pad * 2)
    let circlePath = CGPath(ellipseIn: circleRect, transform: nil)

    // Circular avatar badge
    ctx.saveGState()
    ctx.addPath(circlePath)
    ctx.clip()

    // Soft dark plum backdrop so pink hair & heterochromia eyes pop on BOTH light and dark menu bars
    let bg = [
        CGColor(red: 0.25, green: 0.11, blue: 0.34, alpha: 1.0),
        CGColor(red: 0.11, green: 0.04, blue: 0.18, alpha: 1.0)
    ] as CFArray
    if let g = CGGradient(colorsSpace: colorSpace, colors: bg, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            g,
            start: CGPoint(x: circleRect.midX, y: circleRect.maxY),
            end: CGPoint(x: circleRect.midX, y: circleRect.minY),
            options: []
        )
    }

    // Zoom cleanly onto Fan Xun'er's face + horns
    let drawW = circleRect.width * 1.72
    let aspect = CGFloat(sprite.height) / CGFloat(sprite.width)
    let drawH = drawW * aspect
    let drawX = circleRect.midX - drawW * 0.50
    let drawY = circleRect.minY - drawH * 0.45
    ctx.draw(sprite, in: CGRect(x: drawX, y: drawY, width: drawW, height: drawH))
    ctx.restoreGState()

    // Crisp rose-tinted ring border
    ctx.addPath(CGPath(ellipseIn: circleRect.insetBy(dx: s * 0.025, dy: s * 0.025), transform: nil))
    ctx.setStrokeColor(CGColor(red: 1.0, green: 0.62, blue: 0.82, alpha: 0.78))
    ctx.setLineWidth(max(1.0, s * 0.05))
    ctx.strokePath()

    return ctx.makeImage()!
}

func pngData(_ cg: CGImage) -> Data {
    let mutable = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(mutable, "public.png" as CFString, 1, nil) else {
        fatalError("Failed to create PNG data destination")
    }
    CGImageDestinationAddImage(dest, cg, nil)
    guard CGImageDestinationFinalize(dest) else {
        fatalError("Failed to finalize PNG data")
    }
    return mutable as Data
}

func writeICNS(to url: URL, entries: [(String, CGImage)]) {
    var body = Data()
    for (fourCC, cg) in entries {
        let payload = pngData(cg)
        let chunkLen = UInt32(8 + payload.count).bigEndian
        body.append(contentsOf: fourCC.utf8)
        withUnsafeBytes(of: chunkLen) { body.append(contentsOf: $0) }
        body.append(payload)
    }
    var file = Data()
    file.append(contentsOf: "icns".utf8)
    let totalLen = UInt32(8 + body.count).bigEndian
    withUnsafeBytes(of: totalLen) { file.append(contentsOf: $0) }
    file.append(body)
    do {
        try file.write(to: url)
    } catch {
        fatalError("Failed to write ICNS \(url.path): \(error)")
    }
}

let toastSprite = loadGifFrame("fan_03.gif", fraction: 0.85)
let faceSprite = loadGifFrame("fan_33.gif", fraction: 0.0)

// 1. Main 1024x1024 logo.png
let logo1024 = renderAppLogo(size: 1024, sprite: toastSprite)
let logoURL = assetsDir.appendingPathComponent("logo.png")
savePNG(logo1024, to: logoURL)
print("Generated \(logoURL.path)")

// 2. Native multi-resolution macOS AppIcon.icns (standard PNG-in-ICNS chunks: 16..1024px)
let icnsEntries: [(String, CGImage)] = [
    ("icp4", renderAppLogo(size: 16, sprite: toastSprite)),
    ("icp5", renderAppLogo(size: 32, sprite: toastSprite)),
    ("ic11", renderAppLogo(size: 32, sprite: toastSprite)),
    ("icp6", renderAppLogo(size: 64, sprite: toastSprite)),
    ("ic12", renderAppLogo(size: 64, sprite: toastSprite)),
    ("ic07", renderAppLogo(size: 128, sprite: toastSprite)),
    ("ic13", renderAppLogo(size: 256, sprite: toastSprite)),
    ("ic08", renderAppLogo(size: 256, sprite: toastSprite)),
    ("ic14", renderAppLogo(size: 512, sprite: toastSprite)),
    ("ic09", renderAppLogo(size: 512, sprite: toastSprite)),
    ("ic10", logo1024),
]
let icnsURL = assetsDir.appendingPathComponent("AppIcon.icns")
writeICNS(to: icnsURL, entries: icnsEntries)
print("Generated \(icnsURL.path)")

// 3. Menu bar avatar icons (20pt = 20px @1x, 40px @2x)
savePNG(renderMenubarAvatar(size: 20, sprite: faceSprite), to: assetsDir.appendingPathComponent("menubar-icon.png"))
savePNG(renderMenubarAvatar(size: 40, sprite: faceSprite), to: assetsDir.appendingPathComponent("menubar-icon@2x.png"))
print("Generated menubar-icon.png & menubar-icon@2x.png")
