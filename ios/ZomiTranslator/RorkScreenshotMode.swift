import SwiftUI

nonisolated enum RorkScreenshotMode {
    #if DEBUG && targetEnvironment(simulator)
    static let scenario = UserDefaults.standard.string(forKey: "RORK_SCREENSHOT_SCENARIO")
    static let target = UserDefaults.standard.string(forKey: "RORK_SCREENSHOT_TARGET")
    #else
    static let scenario: String? = nil
    static let target: String? = nil
    #endif
}

extension View {
    func screenshotScreen(_ target: String, scenario: String) -> some View {
        #if DEBUG && targetEnvironment(simulator)
        overlay(alignment: .topLeading) {
            if RorkScreenshotMode.scenario == scenario {
                VStack(spacing: 0) {
                    Color.clear.frame(width: 2, height: 2)
                        .accessibilityElement()
                        .accessibilityIdentifier("rork.screenshot.ready.\(scenario)")
                    if RorkScreenshotMode.target == target {
                        Color.clear.frame(width: 2, height: 2)
                            .accessibilityElement()
                            .accessibilityLabel("rork.screenshot.target.\(target)")
                    }
                }
            }
        }
        #else
        self
        #endif
    }
}
