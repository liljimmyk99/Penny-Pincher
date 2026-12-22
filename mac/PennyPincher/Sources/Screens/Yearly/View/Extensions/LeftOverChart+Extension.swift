import Charts
import SwiftUI

extension LeftOverChart {
    /// A tap on the chart: passes the id of the month in that row to `onSelect`.
    /// - Parameters:
    ///   - location: Where the tap landed, in the chart.
    ///   - proxy: Turns a position into a month's label.
    ///   - geometry: Finds the plot inside the chart.
    func select(at location: CGPoint, proxy: ChartProxy, geometry: GeometryProxy) {
        guard let frame = proxy.plotFrame else { return }
        let y = location.y - geometry[frame].origin.y
        if let label: String = proxy.value(atY: y), let item = items.first(where: { $0.label == label }) {
            onSelect(item.id)
        }
    }
}
