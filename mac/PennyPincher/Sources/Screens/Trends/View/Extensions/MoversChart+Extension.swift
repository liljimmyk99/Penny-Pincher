import Charts
import SwiftUI

extension MoversChart {
    /// A tap on the chart: passes the category in that row to `onSelect`.
    /// - Parameters:
    ///   - location: Where the tap landed, in the chart.
    ///   - proxy: Turns a position into a category.
    ///   - geometry: Finds the plot inside the chart.
    func select(at location: CGPoint, proxy: ChartProxy, geometry: GeometryProxy) {
        guard let frame = proxy.plotFrame else { return }
        let y = location.y - geometry[frame].origin.y
        if let id: String = proxy.value(atY: y) {
            onSelect(id)
        }
    }
}
