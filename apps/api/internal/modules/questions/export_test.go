package questions

// Bank is the real question list, for the test that checks its shape. The
// question writer appends to it in a pull request, and that test is the gate.
var Bank = bank

// SetBank swaps the question list, so a test can use a small one and reach
// "every question has been used" without answering a hundred days.
func (s *Service) SetBank(b []string) { s.bank = b }
