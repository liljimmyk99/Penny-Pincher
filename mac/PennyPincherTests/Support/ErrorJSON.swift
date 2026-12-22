/// The API's error body.
/// - Parameter code: The error's code.
/// - Returns: The JSON, with a fixed message.
func errorJSON(_ code: String) -> String {
    #"{"error":{"code":"\#(code)","message":"test message"}}"#
}
