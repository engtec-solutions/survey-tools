Feature: Entering observations
  As a surveyor
  I want to type or paste my field observations in the form I have them
  So that I can adjust a traverse without preparing the data first

  Scenario Outline: An angle can be typed in any usual form
    When I type "<typed>" as an angle
    Then the angle is shown as "<shown>"

    Examples:
      | typed         | shown          |
      | 89 57 41      | 89°57′41″      |
      | 89°57'41"     | 89°57′41″      |
      | 89-57-41      | 89°57′41″      |
      | 89:57:41.5    | 89°57′41.5″    |
      | 89d57m41s     | 89°57′41″      |
      | 89 5 7        | 89°05′07″      |
      | 89.9614       | 89°57′41.04″   |
      | 89 57.5       | 89°57′30″      |
      | 89            | 89°00′00″      |

  Scenario Outline: A distance or coordinate shows at least the millimetre
    When I type "<typed>" as a distance
    Then the distance is shown as "<shown>"

    Examples:
      | typed      | shown     |
      | 112.9      | 112.900   |
      | 112.9195   | 112.9195  |
      | 4,512.386  | 4512.386  |
      | 112.919 m  | 112.919   |

  Scenario Outline: A wrong value is kept and its cell says what is wrong
    Given the example "link-traverse"
    When I enter "<typed>" in "<cell>"
    Then the traverse is "wrong"
    And "<cell>" still holds "<typed>"
    And "<cell>" says "<message>"

    Examples:
      | cell           | typed    | message                                  |
      | rows.1.angle   | abc      | Enter degrees, minutes and seconds       |
      | rows.1.angle   | 400 0 0  | must be less than 360                    |
      | rows.1.angle   | 89 75 00 | Minutes must be a whole number           |
      | rows.1.dist    | 112,919  | Use a point for the decimals             |
      | rows.1.dist    | -5       | must be more than 0                      |
      | rows.2.name    | T1       | used more than once                      |
      | start.e        | north    | Enter a number                           |
      | settings.k     | 0        | must be from 0.1 to 3600                 |

  Scenario: A new traverse shows no errors
    Given a new traverse
    Then the traverse is "blank"

  Scenario: Missing values are listed, but they are not errors
    Given the example "link-traverse"
    When I enter "" in "rows.2.dist"
    Then the traverse is "incomplete"
    And "rows.2.dist" is still needed

  Scenario: Empty rows between the two ends are ignored
    Given the example "link-traverse"
    When I add a station after row 2
    Then there are 7 rows
    And the traverse is "done"

  Scenario: The first and last rows are the known points
    Given a new traverse
    When I enter "CP1" in "rows.0.name"
    And I enter "CP2" in "rows.4.name"
    Then "start.id" still holds "CP1"
    And "end.id" still holds "CP2"

  Scenario: In a closed loop the last station is the first station
    Given a new traverse
    When I choose a closed loop
    And I enter "A" in "rows.0.name"
    Then "rows.4.name" still holds "A"

  Scenario: The start and end stations cannot be removed
    Given the example "link-traverse"
    When I remove row 0
    And I remove row 5
    Then there are 6 rows

  Scenario: The angle of each row says which stations it is between
    Given the example "link-traverse"
    Then the angle in row 0 is from "CP3" to "T1"
    And the angle in row 5 is from "T4" to "CP4"
