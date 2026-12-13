Feature: Record a phone layout

  @AC29
  Scenario: Reject an invalid viewport
    When I set an odd, fractional, out-of-range or unknown viewport option
    Then the command exits before starting the browser and names the viewport problem

  @AC30
  Scenario: Sign in on the emulated phone
    Given a demo with a 402 × 874 viewport at scale 3 and mobile enabled
    When I sign in interactively and tap the first field
    Then the site sees 402 × 874 at scale 3 with a coarse pointer and a touch tap
    And the recording sees the same device

  @AC31 @AC32
  Scenario: Record a full portrait frame with taps
    Given a responsive page with contrasting marks in each corner
    When I record a tap with a top caption
    Then the WebM is 402 × 874 and a decoded frame shows every corner mark
    And the PNG is 1206 × 2622
    And no cursor is drawn

  @AC32
  Scenario: Take only phone screenshots
    When I run the phone example with video disabled
    Then it writes a 1206 × 2622 PNG and no WebM
