import WidgetKit
import SwiftUI

@main
struct ZomiWidgetBundle: WidgetBundle {
    var body: some Widget {
        ZomiWidget()
        QuickTranslateWidget()
    }
}
