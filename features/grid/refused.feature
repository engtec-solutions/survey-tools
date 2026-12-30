Feature: Common points that cannot give a transformation
  As a site engineer
  I want to know which value is wrong
  So that I can correct it

  Scenario: One point is not enough
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
    When the transformation is calculated
    Then "common_points" is refused with the message "at least two points"

  Scenario: A point that is switched off does not count
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P2 | 1100 | 2000 | 180 | 260 |
    And the point "P2" is switched off
    When the transformation is calculated
    Then "common_points" is refused with the message "switch them on"

  Scenario: Two points in the same place
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P2 | 1100 | 2000 | 100 | 200 |
    When the transformation is calculated
    Then "common_points[1].b.e" is refused with the message "This is the position of P1 in Site grid"

  Scenario: A name is used two times
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P1 | 1100 | 2000 | 180 | 260 |
    When the transformation is calculated
    Then "common_points[1].id" is refused with the message "used more than once"

  Scenario: A coordinate is missing
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P2 | 1100 | -    | 180 | 260 |
    When the transformation is calculated
    Then "common_points[1].a.n" is refused with the message "Enter the Northing in National grid"

  Scenario: The scale and the tolerance have limits
    Given these common points:
      | P1 | 1000 | 2000 | 100 | 200 |
      | P2 | 1100 | 2000 | 180 | 260 |
    And the scale is entered as 0.0
    And the tolerance is 0.0 mm
    When the transformation is calculated
    Then "scale.value" is refused with the message "from 0.001 to 1000"
    And "tolerance_mm" is refused with the message "from 0.1 to 100000"

  Scenario: Points with no common shape
    Given these common points:
      | A | 0  | 0  | 0  | 0  |
      | B | 10 | 0  | 0  | 10 |
      | C | 10 | 10 | 10 | 10 |
      | D | 0  | 10 | 10 | 0  |
    When the transformation is calculated
    Then "common_points" is refused with the message "do not have the same shape"

  Scenario: A traverse file is not a transformation
    Given the text is "{}"
    When the transformation is calculated
    Then "file" is refused with the message "not a grid transformation file"
