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
        color: CGColor(red: 0.02, green: 0.08, blue: 0.16, alpha: 0.48)
    )
    ctx.addPath(tilePath)
    ctx.setFillColor(CGColor(red: 0.07, green: 0.22, blue: 0.42, alpha: 1.0))
    ctx.fillPath()
    ctx.restoreGState()

    // 2. Clipped icon tile interior
    ctx.saveGState()
    ctx.addPath(tilePath)
    ctx.clip()

    // Classic Vault-Tec Royal Blue vertical poster gradient
    let bgColors = [
        CGColor(red: 0.14, green: 0.44, blue: 0.78, alpha: 1.0), // bright Vault-Tec blue
        CGColor(red: 0.09, green: 0.30, blue: 0.58, alpha: 1.0), // mid royal blue
        CGColor(red: 0.05, green: 0.17, blue: 0.35, alpha: 1.0)  // deep navy base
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

    // Warm Vault-Tec Golden Sunburst halo behind Vault Boy
    let glowColors = [
        CGColor(red: 1.00, green: 0.86, blue: 0.18, alpha: 0.56),
        CGColor(red: 0.96, green: 0.78, blue: 0.10, alpha: 0.24),
        CGColor(red: 0.16, green: 0.48, blue: 0.82, alpha: 0.0)
    ] as CFArray
    let glowLocs: [CGFloat] = [0.0, 0.50, 1.0]
    if let glow = CGGradient(colorsSpace: colorSpace, colors: glowColors, locations: glowLocs) {
        let glowCenter = CGPoint(x: tileRect.midX, y: tileRect.minY + tileRect.height * 0.54)
        ctx.drawRadialGradient(
            glow,
            startCenter: glowCenter,
            startRadius: 0,
            endCenter: glowCenter,
            endRadius: tileRect.width * 0.58,
            options: []
        )
    }

    // Crisp retro Vault-Tec gold poster emblem ring
    ctx.saveGState()
    let ringCenter = CGPoint(x: tileRect.midX, y: tileRect.minY + tileRect.height * 0.52)
    let ringRadius = tileRect.width * 0.40
    ctx.setStrokeColor(CGColor(red: 0.98, green: 0.84, blue: 0.16, alpha: 0.55))
    ctx.setLineWidth(s * 0.012)
    ctx.addArc(center: ringCenter, radius: ringRadius, startAngle: 0, endAngle: .pi * 2, clockwise: false)
    ctx.strokePath()
    ctx.restoreGState()

    // 3. Draw Iconic Fallout 4 Vault Boy Thumbs Up (pip_33.gif)
    let maxW = tileRect.width * 0.86
    let maxH = tileRect.height * 0.86
    let scale = min(maxW / CGFloat(sprite.width), maxH / CGFloat(sprite.height))
    let drawW = CGFloat(sprite.width) * scale
    let drawH = CGFloat(sprite.height) * scale
    let drawX = tileRect.midX - drawW * 0.50
    let drawY = tileRect.midY - drawH * 0.50

    ctx.saveGState()
    ctx.setShadow(
        offset: CGSize(width: 0, height: -s * 0.012),
        blur: s * 0.028,
        color: CGColor(red: 0.02, green: 0.08, blue: 0.18, alpha: 0.55)
    )
    ctx.draw(sprite, in: CGRect(x: drawX, y: drawY, width: drawW, height: drawH))
    ctx.restoreGState()

    // Top subtle poster sheen
    let sheenColors = [
        CGColor(red: 1.0, green: 0.98, blue: 0.86, alpha: 0.18),
        CGColor(red: 1.0, green: 0.98, blue: 0.86, alpha: 0.0)
    ] as CFArray
    if let sheen = CGGradient(colorsSpace: colorSpace, colors: sheenColors, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            sheen,
            start: CGPoint(x: tileRect.midX, y: tileRect.maxY),
            end: CGPoint(x: tileRect.midX, y: tileRect.maxY - tileRect.height * 0.30),
            options: []
        )
    }

    // Crisp Vault-Tec gold inner rim highlight
    ctx.addPath(makeSquirclePath(in: tileRect.insetBy(dx: s * 0.008, dy: s * 0.008), radius: cornerRadius - s * 0.008))
    ctx.setStrokeColor(CGColor(red: 0.97, green: 0.82, blue: 0.10, alpha: 0.78))
    ctx.setLineWidth(s * 0.016)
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

    // Crisp Vault-Tec Blue backdrop so golden Vault Boy pops on BOTH light and dark menu bars
    let bg = [
        CGColor(red: 0.14, green: 0.45, blue: 0.78, alpha: 1.0),
        CGColor(red: 0.06, green: 0.22, blue: 0.44, alpha: 1.0)
    ] as CFArray
    if let g = CGGradient(colorsSpace: colorSpace, colors: bg, locations: [0.0, 1.0]) {
        ctx.drawLinearGradient(
            g,
            start: CGPoint(x: circleRect.midX, y: circleRect.maxY),
            end: CGPoint(x: circleRect.midX, y: circleRect.minY),
            options: []
        )
    }

    // Frame Vault Boy's smiling face + thumbs up cleanly inside the circle
    let drawW = circleRect.width * 1.15
    let aspect = CGFloat(sprite.height) / CGFloat(sprite.width)
    let drawH = drawW * aspect
    let drawX = circleRect.midX - drawW * 0.50
    let drawY = circleRect.midY - drawH * 0.48
    ctx.draw(sprite, in: CGRect(x: drawX, y: drawY, width: drawW, height: drawH))
    ctx.restoreGState()

    // Crisp Vault-Tec gold ring border
    ctx.addPath(CGPath(ellipseIn: circleRect.insetBy(dx: s * 0.03, dy: s * 0.03), transform: nil))
    ctx.setStrokeColor(CGColor(red: 0.97, green: 0.82, blue: 0.10, alpha: 0.95))
    ctx.setLineWidth(max(1.2, s * 0.065))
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

let toastSprite = loadGifFrame("pip_33.gif", fraction: 0.5)
let faceSprite = loadGifFrame("pip_33.gif", fraction: 0.5)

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
