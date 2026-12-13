Feature: Record interactive terminal demonstrations
  Scenario: Show a command and its result
    Given a local shell running in a real PTY
    When I type a command, correct a character with Backspace and press Enter
    Then I can wait for its visible output by text and regular expression
    And I can frame rows 1 through 3 in a PNG and WebM

  Scenario: Fail safely
    Then empty command arrays and invalid row ranges fail with a diagnostic
    And a timeout waiting for absent output releases the child and terminal
    And navigating away cannot send input to the child
