import Charts
import SwiftUI

extension RankedBarsChart {
    /// Passes the tapped bar's id to `onSelect`, worked out from where in the plot the tap landed.
    /// A tap outside every bar's row does nothing.
    /// - Parameters:
    ///   - location: The tap, in the chart's coordinates.
    ///   - proxy: Turns a height in the plot into a bar's id.
    ///   - geometry: Gives the plot's frame inside the chart.
    func select(at location: CGPoint, proxy: ChartProxy, geometry: GeometryProxy) {
        guard let frame = proxy.plotFrame else { return }
        let y = location.y - geometry[frame].origin.y
        if let id: String = proxy.value(atY: y) {
            onSelect(id)
        }
    }
}
