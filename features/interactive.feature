  @AC17
  Scenario: Log in privately before a web recording
    Given a web demo whose first step needs an authenticated session
    When I launch it with --interactive
    Then a private loopback viewer lets me sign in while recording is paused
    And missing or incorrect session links cannot access the page
    When I select Resume
    Then the demo runs with my browser session and records only the walkthrough
    And no login input appears in command output
