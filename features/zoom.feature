Feature: Guide attention while recording
  Scenario Outline: Focus and interact
    Given a visible button on <surface>
    When I caption the frame and zoom to that button
    Then the button grows smoothly and the surroundings darken
    And the caption stays fixed and a click lands on the button
    And a clean PNG shows the focus without input cues
    When I reset zoom
    Then the original framing returns
    Examples:
      | surface |
      | a page |
      | a modal dialog |
  Scenario: Focus a terminal row
    When I zoom to a viewport rectangle with zero dim and duration
    Then the row enlarges immediately without darkening nearby text
  Scenario: Reject invalid focus
    When I zoom with a negative duration or empty rectangle
    Then the recording fails with a zoom diagnostic
