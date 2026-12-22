import Charts
import SwiftUI

extension TrendBarsChart {
    /// A tap on the chart: passes the month in that column to `onSelect`.
    /// - Parameters:
    ///   - location: Where the tap landed, in the chart.
    ///   - proxy: Turns a position into a month.
    ///   - geometry: Finds the plot inside the chart.
    func select(at location: CGPoint, proxy: ChartProxy, geometry: GeometryProxy) {
        guard let frame = proxy.plotFrame else { return }
        let x = location.x - geometry[frame].origin.x
        if let id: String = proxy.value(atX: x) {
            onSelect(id)
        }
    }
}
