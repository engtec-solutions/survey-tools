Feature: Least squares adjustment
  As a surveyor
  I want a least squares adjustment of the same observations
  So that I can judge the quality of the survey

  # A straight traverse with two equal legs. Each distance is 2 mm too long.
  # The hand calculation is written out in crates/core/tests/hand_calculation.rs.
  Background:
    Given the start point "A" at E 0.000 N 0.000 with reference "R1" at E 0.000 N 100.000
    And the end point "C" at E 200.000 N 0.000 with reference "R2" at E 200.000 N 100.000
    And the standard errors are 5.0 seconds, 2.0 mm and 0.0 ppm
    And these observations:
      | station | angle     | distance |
      | A       | 90 00 00  | 100.002  |
      | B       | 180 00 00 | 100.002  |
      | C       | 90 00 00  |          |

  Scenario: The solution converges
    When the traverse is calculated
    Then the least squares solution converges in fewer than 10 iterations
    And the last coordinate change is less than 0.01 mm

  Scenario: Every observation has a residual
    When the traverse is calculated
    Then the residual of the distance from "A" to "B" is -2.00 mm
    And the residual of the distance from "B" to "C" is -2.00 mm
    And the residual of the angle at "A" is 0.0 seconds
    And the residual of the angle at "B" is 0.0 seconds
    And the residual of the angle at "C" is 0.0 seconds

  Scenario: Degrees of freedom and variance factor
    When the traverse is calculated
    Then there are 3 degrees of freedom
    And the variance factor is 0.6667

  # The limits of sigma0 are in Schofield and Breach, Engineering Surveying, 6th edition, 7.9.2.
  Scenario Outline: The variance factor has a one-sided chi-squared test
    Given the probability of error of the chi-squared test is <percent>%
    When the traverse is calculated
    Then the limit of the variance factor is <factor> and the limit of sigma0 is <sigma0>
    And the chi-squared test is passed

    Examples:
      | percent | factor | sigma0 |
      | 10.0    | 2.084  | 1.44   |
      | 5.0     | 2.605  | 1.61   |
      | 2.0     | 3.279  | 1.81   |
      | 1.0     | 3.782  | 1.94   |

  Scenario Outline: The probability decides if the same observations pass
    Given distance 1 is 100.006 m
    And distance 2 is 100.002 m
    And the probability of error of the chi-squared test is <percent>%
    When the traverse is calculated
    Then the variance factor is 2.6667
    And the chi-squared test is <verdict>

    Examples:
      | percent | verdict |
      | 5.0     | failed  |
      | 2.0     | passed  |

  Scenario: A small variance factor passes
    Given distance 1 is 100.000 m
    And distance 2 is 100.000 m
    When the traverse is calculated
    Then the variance factor is 0.0000
    And the chi-squared test is passed

  Scenario: Standard errors and the error ellipse
    When the traverse is calculated
    Then the unscaled standard errors of "B" are E 1.414 mm and N 0.990 mm
    And the standard errors of "B" are E 1.155 mm and N 0.808 mm
    And the error ellipse of "B" has axes of 1.155 mm and 0.808 mm
    And the long axis of the error ellipse of "B" is on a bearing of 90.0 degrees

  Scenario: The two methods are compared
    When the traverse is calculated
    Then the two methods differ at "B" by E 0.0 mm and N 0.0 mm

  Scenario: A traverse with one leg has nothing for least squares to find
    Given the end point "C" at E 100.000 N 0.000 with reference "R2" at E 100.000 N 100.000
    And these observations:
      | station | angle    | distance |
      | A       | 90 00 00 | 100.002  |
      | C       | 90 00 00 |          |
    When the traverse is calculated
    Then the linear misclosure is 0.0020 m
    And least squares is refused with the message "needs at least one unknown station"
