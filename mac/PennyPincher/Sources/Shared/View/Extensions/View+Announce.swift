import SwiftUI

extension View {
    /// Reads a message out with VoiceOver when the view appears and whenever the message changes,
    /// as the web app's live regions do. For banners, which appear without taking the focus.
    /// - Parameter message: The text to read.
    /// - Returns: The view.
    func announced(_ message: String) -> some View {
        onChange(of: message, initial: true) { _, new in
            var text = AttributedString(new)
            // High: the click that caused it must not cut it off.
            text.accessibilitySpeechAnnouncementPriority = .high
            AccessibilityNotification.Announcement(text).post()
        }
    }
}
