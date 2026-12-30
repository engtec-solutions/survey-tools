Feature: Invalid input is refused
  As a surveyor
  I want a plain message when something is missing or wrong
  So that I can correct it

  Background:
    Given the example file "link-traverse.json"

  Scenario: There are too few stations
    Given only the first station is kept
    When the traverse is calculated
    Then "station_ids" is refused with the message "at least two stations"

  Scenario: A loop needs three legs
    Given a loop traverse with 2 legs and no errors
    When the traverse is calculated
    Then "station_ids" is refused with the message "at least three legs"

  Scenario: A distance is missing
    Given distance 2 is missing
    When the traverse is calculated
    Then "legs[1].dist" is refused with the message "Enter the distance"

  Scenario Outline: A distance is not possible
    Given distance 2 is <distance> m
    When the traverse is calculated
    Then "legs[1].dist" is refused with the message "must be more than 0"

    Examples:
      | distance |
      | 0.000    |
      | -25.500  |

  Scenario Outline: An angle is outside its range
    Given angle 2 is "<angle>"
    When the traverse is calculated
    Then "angles[1].dms" is refused with the message "<message>"

    Examples:
      | angle     | message            |
      | 360 00 00 | less than 360      |
      | 400 10 10 | less than 360      |
      | -10 00 00 | from 0 to 359      |
      | 120 60 00 | from 0 to 59       |
      | 120 10 60 | less than 60       |

  Scenario: A probability of error is not possible
    Given the probability of error of the chi-squared test is 95.0%
    When the traverse is calculated
    Then "chi_squared_percent" is refused with the message "from 0.1 to 50"

  Scenario: Every problem is reported at once
    Given distance 1 is missing
    And angle 3 is "120 75 00"
    When the traverse is calculated
    Then "legs[0].dist" is refused with the message "Enter the distance"
    And "angles[2].dms" is refused with the message "from 0 to 59"

  Scenario: A reference point is in the same place as its station
    Given the start reference point is moved onto the start point
    When the traverse is calculated
    Then "start_ref.e" is refused with the message "same position"

  Scenario: The text is not a traverse file
    Given the text "hello" in place of a traverse file
    When the traverse is calculated
    Then "file" is refused with the message "not a traverse file"
