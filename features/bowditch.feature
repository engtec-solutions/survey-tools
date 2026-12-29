Feature: Bowditch adjustment
  As a learner
  I want to see every step of a Bowditch adjustment
  So that I can check my own calculation

  # The true positions are A (1000, 1000), B (1100, 1000) and C (1100, 1100).
  # Every angle is 10" too large. Leg A-B is 10 mm too long and leg B-C is 20 mm too long.
  # The hand calculation is written out in crates/core/tests/hand_calculation.rs.
  Background:
    Given the start point "A" at E 1000.000 N 1000.000 with reference "R1" at E 1000.000 N 1100.000
    And the end point "C" at E 1100.000 N 1100.000 with reference "R2" at E 1200.000 N 1100.000
    And these observations:
      | station | angle     | distance |
      | A       | 90 00 10  | 100.010  |
      | B       | 90 00 10  | 100.020  |
      | C       | 270 00 10 |          |

  Scenario: The angular misclosure is the computed bearing minus the known bearing
    When the traverse is calculated
    Then the computed final bearing is 90°00'30.0"
    And the known final bearing is 90°00'00.0"
    And the angular misclosure is 30.0 seconds

  Scenario: The angular misclosure is shared equally between the angles
    When the traverse is calculated
    Then the correction to every angle is -10.0 seconds
    And the corrected angle at "A" is 90°00'00.0"
    And the corrected angle at "B" is 90°00'00.0"
    And the corrected angle at "C" is 270°00'00.0"

  Scenario: The bearings come from the corrected angles
    When the traverse is calculated
    Then the bearing from "A" to "B" is 90°00'00.0"
    And the bearing from "B" to "C" is 0°00'00.0"

  Scenario: The coordinate differences come from the distance and the bearing
    When the traverse is calculated
    Then the coordinate difference from "A" to "B" is E 100.010 N 0.000
    And the coordinate difference from "B" to "C" is E 0.000 N 100.020

  Scenario: The linear misclosure and the accuracy ratio
    When the traverse is calculated
    Then the misclosure is E 0.010 N 0.020
    And the linear misclosure is 0.0224 m
    And the accuracy ratio is 1 in 8946

  Scenario: The corrections are in proportion to the leg lengths
    When the traverse is calculated
    Then every Bowditch correction divided by its leg length is the same
    And the Bowditch corrections add up to E -0.010 N -0.020

  Scenario: The adjusted traverse closes on the known point
    When the traverse is calculated
    Then the Bowditch position of "B" is E 1100.005 N 999.990
    And the last leg ends exactly on the known end point

  Scenario Outline: The angular misclosure is compared with the limit
    Given the allowable misclosure factor is <k> seconds
    When the traverse is calculated
    Then the allowable misclosure is <limit> seconds
    And the angular misclosure is <verdict> the limit

    Examples:
      | k    | limit | verdict |
      | 10.0 | 17.32 | outside |
      | 20.0 | 34.64 | within  |
